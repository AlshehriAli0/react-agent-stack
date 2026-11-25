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
# The controls each app exposes are found by reading its accessibility tree, once,
# after the app is built, and written to eval/runs/<arm>/perf/driver.env. Three agents
# label their buttons three ways, and a driver that guesses a label presses the wrong
# thing and reports it as a measurement. Every variable it needs:
#
#   GRID LIST          the two view switches                    turn one
#   KEEP               keep the item on screen                  turn one
#   CLOSE              agent-device arguments that leave detail turn one
#   SIMILAR_KEEP       keep, inside the similar list on detail  turn two
#   PANEL              opens the kept panel over the feed       turn one, measured for turn two
#   PANEL_REMOVE       removes the first row inside that panel  turn two
#
# A variable left empty skips its interaction and says so; it is never guessed.
#
# Every interaction is checked against a precondition, because an app that has drifted
# onto another screen silently answers a different question. Three driver facts, each
# found by checking the app rather than an exit code (eval 2, iPhone 17 Pro simulator):
#
#   The keyboard's delete key cannot be pressed by ref or by label. The node labelled
#   "delete" reports a rect centred on the "v" key, so pressing it types a character.
#   `press 375 707` is the coordinate that deletes on this simulator.
#   An empty fill is rejected, so a field is emptied by repeated deletes and verified.
#   agent-device scroll does not move every list, so a scroll is kept only where the
#   first visible cell is seen to change.
set -u
ARM="$1"; BUNDLE="$2"; PORT="$3"
SIM="${SIM:-D2B9069C-A2CE-45CE-BED7-0E0B268713CD}"
U="ws://localhost:$PORT/__genie/ws"
HERE="${0:A:h}"
PERF="$HERE/../runs/$ARM/perf"
mkdir -p "$PERF"
DRIVER="$PERF/driver.env"
[ -f "$DRIVER" ] || { echo "no $DRIVER: read the app's accessibility tree and write its controls there first"; exit 1; }
GRID=""; LIST=""; KEEP=""; CLOSE="back"; SIMILAR_KEEP=""; PANEL=""; PANEL_REMOVE=""
source "$DRIVER"

CSV="$PERF/00-react-work.csv"
echo "interaction,renders,updates,mounts,components,renderTimeMs,worstCommitMs,slowestComponent,slowestPeakMs,commits,coverage" > "$CSV"

B='{"budget":{"fiberLimit":20000,"operationLimit":2000000,"timeLimitMs":500,"targetOperationReserve":500000,"targetTimeReserveMs":250,"adaptive":false},"lifecycle":{"bufferLimit":20000,"targetReserve":5000}}'

snap() { agent-device snapshot -i 2>/dev/null; }
ref() { snap | grep -m1 "$1" | grep -oE '@e[0-9]+' | head -1; }
firstCell() { snap | grep -m1 '\[cell\]'; }
fieldText() { snap | grep -m1 'text-field' | sed 's/.*text-field\] *//;s/ *\[editable\].*//'; }
emptyField() { for _ in 1 2 3 4 5 6 7 8; do [ -z "$(fieldText)" ] && break; agent-device press 375 707 >/dev/null 2>&1; done; }
onFeed() { snap | grep -qE '\[cell\]|text-field'; }
backToFeed() { for _ in 1 2 3; do onFeed && break; eval "agent-device $CLOSE" >/dev/null 2>&1; sleep 1; done; }
skip() { echo "  $1: SKIPPED, $2 is not set in driver.env"; echo "$1,0,0,0,0,0,0,none,0,0,not-drivable" >> "$CSV"; }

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

# ----- turn one

emptyField
measure one-keystroke "agent-device fill $(ref 'text-field') 'l' --settle"
measure clear-search "emptyField"

if [ -n "$GRID" ] && [ -n "$LIST" ]; then
  measure switch-to-grid "agent-device press '$GRID' --settle"
  agent-device press "$LIST" --settle >/dev/null 2>&1
else
  skip switch-to-grid GRID
fi

before="$(firstCell)"
measure scroll-40-rows "agent-device scroll down 4000"
[ "$before" = "$(firstCell)" ] && echo "    the list did not move, so that row is not a measurement"
agent-device scroll top >/dev/null 2>&1

if [ -n "$KEEP" ]; then measure keep-one-item "agent-device press '$KEEP' --settle"; else skip keep-one-item KEEP; fi
measure open-detail "agent-device press $(ref '\[cell\]') --settle"

# ----- turn two, on the detail screen: keep one from the similar list. Feature 14:
# it has to show as kept everywhere it is on screen, so this counts what that costs.

if [ -n "$SIMILAR_KEEP" ]; then
  agent-device scroll down 600 >/dev/null 2>&1
  measure keep-from-similar "agent-device press '$SIMILAR_KEEP' --settle"
else
  skip keep-from-similar SIMILAR_KEEP
fi
measure back-to-feed "backToFeed"

# ----- the kept panel over the feed. Feature 15: removing from it has to change the
# list under it in the same frame, so the removal is measured with the list visible.

if [ -n "$PANEL" ]; then
  measure open-kept-list "agent-device press '$PANEL' --settle"
  before="$(firstCell)"
  measure scroll-inside-panel "agent-device scroll down 800"
  [ "$before" = "$(firstCell)" ] && echo "    the panel did not scroll, so that row is not a measurement"
  if [ -n "$PANEL_REMOVE" ]; then
    measure remove-from-panel "agent-device press '$PANEL_REMOVE' --settle"
  else
    skip remove-from-panel PANEL_REMOVE
  fi
else
  skip open-kept-list PANEL
  skip scroll-inside-panel PANEL
  skip remove-from-panel PANEL
fi

echo "=== $ARM"
column -s, -t "$CSV" | sed 's/^/    /'
