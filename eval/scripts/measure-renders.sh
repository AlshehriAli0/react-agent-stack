#!/bin/zsh
# The complete React-work measurement for one arm.
#
#   eval/scripts/measure-renders.sh <arm> <bundle-id> <hub-port>
#
# Both instruments watch the same action, so counts and time describe one event:
#
#   genie-react       exact renders, split into updates and mounts, and per-component
#                     peak self time. At maximum observation budget, because its
#                     defaults (fiberLimit 250, operationLimit 20,000) are exhausted
#                     by a busy commit and are exhausted soonest on the arm doing the
#                     most work, which makes the default lower bounds asymmetric.
#   agent-device      wall-clock commit durations, summed, and the worst single commit.
#
# A render is work React did. A mount is work it did after throwing the previous
# result away, with that component's state, its images and anything it had measured.
# The split matters more than the total.
#
# Commits are recorded and are not the comparison: they said 8 for full against 10 for
# bare on the same keystroke, while renders were 124 against 2,734.
#
# Every interaction relaunches nothing but is checked against a precondition, because
# an app that has drifted onto another screen silently answers a different question.
# Three driver facts, each found by checking the app rather than an exit code:
#
#   The keyboard's delete key cannot be pressed by ref or by label. The node labelled
#   "delete" reports a rect centred on the "v" key, so pressing it types a character.
#   `press 375 707` is the coordinate that deletes on this simulator.
#   An empty fill is rejected, so a field is emptied by repeated deletes and verified.
#   agent-device scroll moves full's list and not bare's, so scroll is kept only where
#   the first visible cell is seen to change.
set -u
ARM="$1"; BUNDLE="$2"; PORT="$3"
SIM=D2B9069C-A2CE-45CE-BED7-0E0B268713CD
U="ws://localhost:$PORT/__genie/ws"
PERF=/Users/ali/Developer/ashstack-react-agent/eval/runs/perf/$ARM
mkdir -p "$PERF"
CSV="$PERF/00-react-work.csv"
echo "interaction,renders,updates,mounts,components,renderTimeMs,worstCommitMs,slowestComponent,slowestPeakMs,commits,coverage" > "$CSV"

B='{"budget":{"fiberLimit":20000,"operationLimit":2000000,"timeLimitMs":500,"targetOperationReserve":500000,"targetTimeReserveMs":250,"adaptive":false},"lifecycle":{"bufferLimit":20000,"targetReserve":5000}}'

case "$ARM" in
  full) GRID='label="Grid"'; LIST='label="List"'; KEEP='label="love"'; CLOSE='back' ;;
  bare) GRID='label="▦"';    LIST='label="☰"';    KEEP='label="♡"';    CLOSE='press '"'"'label="✕"'"'"'' ;;
  *) echo "unknown arm $ARM"; exit 1 ;;
esac

snap() { agent-device snapshot -i 2>/dev/null; }
ref() { snap | grep -m1 "$1" | grep -oE '@e[0-9]+' | head -1; }
fieldText() { snap | grep -m1 'text-field' | sed 's/.*text-field\] *//;s/ *\[editable\].*//'; }
emptyField() { for _ in 1 2 3 4 5 6 7 8; do [ -z "$(fieldText)" ] && break; agent-device press 375 707 >/dev/null 2>&1; done; }
onFeed() { snap | grep -qE '\[cell\]|text-field'; }
backToFeed() { for _ in 1 2 3; do onFeed && break; eval "agent-device $CLOSE" >/dev/null 2>&1; sleep 1; done; }

measure() {
  local name="$1"; local action="$2"
  bunx @genie-react/cli --url "$U" call react_profile_start "$B" >/dev/null 2>&1
  agent-device react-devtools profile start >/dev/null 2>&1
  eval "$action" >/dev/null 2>&1
  sleep 3
  local tl; tl="$(agent-device react-devtools profile stop >/dev/null 2>&1; agent-device react-devtools profile timeline --limit 300 2>&1)"
  local gr; gr="$(bunx @genie-react/cli --url "$U" call react_get_renders '{"limit":1,"appOnly":false}' 2>&1)"
  local pr; pr="$(bunx @genie-react/cli --url "$U" call react_profile_report '{"limit":6}' 2>&1)"
  { echo "=== $name"; echo "--- action: $action"; echo "--- genie renders"; echo "$gr" | head -2;
    echo "--- genie profile"; echo "$pr"; echo "--- agent-device timeline"; echo "$tl"; } > "$PERF/work-$name.txt"

  python3 - "$PERF/work-$name.txt" "$name" "$CSV" <<'PY'
import re, sys
path, name, csv = sys.argv[1:4]
t = open(path).read()
g = t.split("--- genie renders", 1)[-1].split("--- genie profile", 1)[0]
def n(p, s=g):
    m = re.search(p, s); return int(m.group(1)) if m else 0
renders, updates = n(r"≥?(\d+) renders"), n(r"≥?(\d+) updates")
comps, commits = n(r"·\s*(\d+) components"), n(r"(\d+) commits")
exact = "lower bound" not in g
tl = t.split("--- agent-device timeline", 1)[-1]
rows = re.findall(r"#\d+\s+([\d.]+)ms\s+(\d+)\s+components", tl)
ms = sum(float(a) for a, _ in rows)
worst = max((float(a) for a, _ in rows), default=0.0)
pr = t.split("--- genie profile", 1)[-1].split("--- agent-device", 1)[0]
m = re.search(r"slowest \(peak\): ([A-Za-z0-9_()./\[\]-]+) ([\d.]+)ms", pr)
sname, speak = (m.group(1), m.group(2)) if m else ("none", "0")
cov = "exact" if exact else "lower-bound"
open(csv, "a").write(f"{name},{renders},{updates},{renders-updates},{comps},{ms:.1f},{worst:.1f},{sname},{speak},{commits},{cov}\n")
if renders == 0:
    print(f"  {name}: NOT MEASURED, the action produced no commits")
else:
    print(f"  {name}: {renders} renders = {updates}u + {renders-updates}m, {ms:.1f}ms, worst commit {worst:.1f}ms, slowest {sname} {speak}ms [{cov}]")
PY
}

echo "=== $ARM: relaunch"
xcrun simctl terminate "$SIM" "$BUNDLE" >/dev/null 2>&1
xcrun simctl launch "$SIM" "$BUNDLE" >/dev/null 2>&1
sleep 10
agent-device press 'label="Open"' --settle >/dev/null 2>&1
sleep 6
onFeed || { echo "    NOT ON THE FEED after launch, stopping"; snap | head -8; exit 1; }

emptyField
measure one-keystroke "agent-device fill $(ref 'text-field') 'l' --settle"
measure clear-search "emptyField"

measure switch-to-grid "agent-device press '$GRID' --settle"
agent-device press "$LIST" --settle >/dev/null 2>&1

before="$(snap | grep -m1 '\[cell\]')"
measure scroll-40-rows "agent-device scroll down 4000"
[ "$before" = "$(snap | grep -m1 '\[cell\]')" ] && echo "    the list did not move, so that row is not a measurement"
agent-device scroll top >/dev/null 2>&1

measure keep-one-item "agent-device press '$KEEP' --settle"
measure open-detail "agent-device press $(ref '\[cell\]') --settle"
measure back-to-feed "backToFeed"

echo "=== $ARM"
column -s, -t "$CSV" | sed 's/^/    /'
