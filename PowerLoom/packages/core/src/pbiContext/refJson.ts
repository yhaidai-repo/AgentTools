// A reference's record as the reader shows it: indented JSON.
export function refJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}
