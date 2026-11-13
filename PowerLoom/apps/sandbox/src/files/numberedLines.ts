import { TextFile } from "./TextFile";

const DEFAULT_LINES = 2000;
const MAX_LINE_CHARS = 2000;
const MAX_TEXT_CHARS = 120_000;

/** The lines of a file as an agent reads them: numbered like `cat -n` (a tab after the number), from `offset` (1-based) for at most `limit` lines. A long line
 *  and a long result are cut, with a note. */
export function numberedLines(content: string, offset = 1, limit = DEFAULT_LINES): { text: string; totalLines: number } {
  const lines = TextFile.parse(content).lines;
  const shown = lines.slice(offset - 1, offset - 1 + limit);

  if (lines.length === 0) {
    return { text: "(the file is empty)", totalLines: 0 };
  }

  if (shown.length === 0) {
    return { text: `(no lines from line ${offset}; the file has ${lines.length})`, totalLines: lines.length };
  }

  return { text: cutLong(shown.map((line, index) => `${offset + index}\t${cutLine(line)}`)), totalLines: lines.length };
}

function cutLine(line: string): string {
  return line.length <= MAX_LINE_CHARS ? line : `${line.slice(0, MAX_LINE_CHARS)}… [${line.length - MAX_LINE_CHARS} characters cut]`;
}

// Whole lines up to the cap, then a note that says where to go on.
function cutLong(numbered: string[]): string {
  const cut = firstOverTheCap(numbered);

  return cut === -1 ? numbered.join("\n") : `${numbered.slice(0, cut).join("\n")}\n[… more lines follow: read again from line ${firstNumberOf(numbered[cut])}]`;
}

function firstOverTheCap(numbered: string[]): number {
  let size = 0;

  return numbered.findIndex((line) => (size += line.length + 1) > MAX_TEXT_CHARS);
}

function firstNumberOf(numberedLine: string): string {
  return numberedLine.slice(0, numberedLine.indexOf("\t"));
}
