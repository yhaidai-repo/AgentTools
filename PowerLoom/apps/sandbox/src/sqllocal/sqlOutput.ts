export const COLUMN_SEPARATOR = "|";

const MAX_ERRORS = 20;
const MAX_ERROR_CHARS = 500;
const ERROR_START = /^(Msg \d+,|Sqlcmd:)/;

/** The rows sqlcmd printed without headers: one array of trimmed cells per line. */
export function rowsOf(output: string): string[][] {
  return linesOf(output).map((line) => line.split(COLUMN_SEPARATOR).map((cell) => cell.trim()));
}

/** The errors in sqlcmd's output, each as its "Msg ..." line and the message after it. */
export function errorsOf(output: string): string[] {
  const lines = linesOf(output);
  const errors = lines.flatMap((line, index) => ERROR_START.test(line) ? [describe(line, lines[index + 1])] : []);

  return errors.slice(0, MAX_ERRORS);
}

/** The errors of a run that failed; its whole output, cut, when it printed none in sqlcmd's format. */
export function failureOf(output: string): string[] {
  const errors = errorsOf(output);

  return errors.length > 0 ? errors : [output.trim().slice(0, MAX_ERROR_CHARS) || "sqlcmd failed without output"];
}

function describe(header: string, message: string | undefined): string {
  const text = header.startsWith("Sqlcmd:") || message === undefined || ERROR_START.test(message) ? header : `${header}: ${message}`;

  return text.slice(0, MAX_ERROR_CHARS);
}

function linesOf(output: string): string[] {
  return output.split(/\r?\n/).filter((line) => line.trim().length > 0);
}
