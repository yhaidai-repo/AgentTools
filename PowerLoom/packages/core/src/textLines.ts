// A text's lines whatever its line endings (\r\n, \r or \n), so a line check doesn't miss a line written on Windows.
export function textLines(text: string): string[] {
  return text.split(/\r\n|\r|\n/);
}
