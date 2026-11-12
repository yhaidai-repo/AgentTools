/** One word for a POSIX shell: single-quoted, so nothing in it is expanded. */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}
