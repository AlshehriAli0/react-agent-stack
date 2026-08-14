// Terminal output for the scaffold.
//
// No dependency: a gradient is an escape code and a spinner is an interval, and
// neither is worth a package in something people run with `bunx` before they have
// a lockfile.
//
// Everything degrades. Without a TTY the spinner never draws and the colours are
// stripped, so piping to a file or running in CI gives plain readable lines
// rather than a screenful of escape sequences.

const isTTY = process.stdout.isTTY === true;
const useColor = isTTY && !process.env.NO_COLOR;

// why: a pty can report 0 columns, and `?? 80` does not catch it because 0 is
// not nullish — which made clearing the spinner line call repeat(-1) and throw.
const columns = () => {
  const reported = process.stdout.columns;
  return reported === undefined || reported <= 0 ? 80 : reported;
};

type RGB = [number, number, number];

const fg = (text: string, [r, g, b]: RGB) => (useColor ? `\x1b[38;2;${r};${g};${b}m${text}\x1b[0m` : text);

export const dim = (text: string) => (useColor ? `\x1b[2m${text}\x1b[0m` : text);
export const bold = (text: string) => (useColor ? `\x1b[1m${text}\x1b[0m` : text);

const CYAN: RGB = [34, 211, 238];
const VIOLET: RGB = [167, 139, 250];
const GREY: RGB = [113, 113, 122];
const GREEN: RGB = [34, 197, 94];
const RED: RGB = [239, 68, 68];

const mix = (from: RGB, to: RGB, t: number): RGB => [
  Math.round(from[0] + (to[0] - from[0]) * t),
  Math.round(from[1] + (to[1] - from[1]) * t),
  Math.round(from[2] + (to[2] - from[2]) * t),
];

// Colours each column rather than each character, so the ramp stays continuous
// across a glyph that is several characters wide.
const gradient = (line: string, width: number) =>
  [...line].map((char, index) => fg(char, mix(CYAN, VIOLET, width <= 1 ? 0 : index / (width - 1)))).join("");

// Six rows per glyph, drawn once here rather than as pre-joined lines so that
// adding a letter cannot knock the rows out of alignment.
const GLYPHS: Record<string, string[]> = {
  S: ["███████╗", "██╔════╝", "███████╗", "╚════██║", "███████║", "╚══════╝"],
  T: ["████████╗", "╚══██╔══╝", "   ██║   ", "   ██║   ", "   ██║   ", "   ╚═╝   "],
  R: ["██████╗ ", "██╔══██╗", "██████╔╝", "██╔══██╗", "██║  ██║", "╚═╝  ╚═╝"],
  C: [" ██████╗", "██╔════╝", "██║     ", "██║     ", "╚██████╗", " ╚═════╝"],
  K: ["██╗  ██╗", "██║ ██╔╝", "█████╔╝ ", "██╔═██╗ ", "██║  ██╗", "╚═╝  ╚═╝"],
  N: ["███╗   ██╗", "████╗  ██║", "██╔██╗ ██║", "██║╚██╗██║", "██║ ╚████║", "╚═╝  ╚═══╝"],
  A: [" █████╗ ", "██╔══██╗", "███████║", "██╔══██║", "██║  ██║", "╚═╝  ╚═╝"],
  G: [" ██████╗ ", "██╔════╝ ", "██║  ███╗", "██║   ██║", "╚██████╔╝", " ╚═════╝ "],
  E: ["███████╗", "██╔════╝", "█████╗  ", "██╔══╝  ", "███████╗", "╚══════╝"],
  " ": ["    ", "    ", "    ", "    ", "    ", "    "],
};

const word = (text: string) =>
  Array.from({ length: 6 }, (_, row) => [...text].map(char => GLYPHS[char]?.[row] ?? "").join(""));

export const banner = () => {
  // One word per line. "REACT AGENT" on one line is 89 columns and wraps on a
  // standard 80-column terminal, and block letters that wrap are worse than no
  // block letters. Stacked, the widest line is 44, so the threshold below is what
  // the letters actually need rather than a number left over from a longer line.
  const lines = columns() < 50 ? [] : [...word("REACT"), ...word("AGENT"), ...word("STACK")];
  const width = Math.max(...lines.map(line => [...line].length), 1);

  console.log();
  for (const line of lines) console.log(`  ${gradient(line, width)}`);
  console.log(lines.length === 0 ? `\n  ${bold(gradient("REACT AGENT STACK", 17))}` : "");
  console.log(`  ${fg("An Expo app your agent cannot quietly break.", GREY)}\n`);
};

// The two targets, shown rather than asked. Only one of them exists, and a prompt
// whose second option cannot be chosen costs a keystroke and teaches nothing. It is
// here because the name says React and not React Native: web is the plan, and
// somebody reading this line deserves to know which half ships today.
export const platforms = (native: string) => {
  console.log(`  ${fg("●", CYAN)} ${bold("react-native".padEnd(13))} ${dim(native)}`);
  console.log(`  ${fg("○", GREY)} ${dim("react-web".padEnd(13))} ${dim("coming soon")}\n`);
};

const FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

// Runs `work` behind a spinner. On success the line is replaced by a tick and how
// long it took; the work's own output is thrown away, because on a good run
// nobody needs it. On failure it is printed in full, because then it is the
// only thing that matters.
export const task = async <T>(label: string, work: () => Promise<T>): Promise<T> => {
  const started = Date.now();
  let frame = 0;

  const draw = () => {
    process.stdout.write(`\r  ${fg(FRAMES[frame] ?? "", CYAN)} ${label}${" ".repeat(8)}`);
    frame = (frame + 1) % FRAMES.length;
  };

  if (isTTY) draw();
  else console.log(`  ${label}`);

  const timer = isTTY ? setInterval(draw, 80) : undefined;

  const finish = (mark: string, colour: RGB) => {
    if (timer) clearInterval(timer);
    const line = `  ${fg(mark, colour)} ${label} ${dim(seconds(Date.now() - started))}`;
    if (isTTY) process.stdout.write(`\r${" ".repeat(columns() - 1)}\r${line}\n`);
    else console.log(line);
  };

  try {
    const result = await work();
    finish("✔", GREEN);
    return result;
  } catch (error) {
    finish("✖", RED);
    throw error;
  }
};

// Null when there is nobody to ask — no TTY, or the person pressed Ctrl-D. A
// caller has to handle that rather than block a CI run on a question nothing
// will answer.
export const ask = (question: string): string | null => {
  if (process.stdin.isTTY !== true) return null;
  const answer = prompt(`  ${fg("›", CYAN)} ${question}`);
  return answer === null ? null : answer.trim();
};

export const note = (text: string) => console.log(`  ${fg("│", GREY)} ${dim(text)}`);

export const heading = (text: string) => console.log(`\n  ${bold(text)}\n`);

export const failure = (text: string) => console.error(`\n  ${fg("✖", RED)} ${text}\n`);
