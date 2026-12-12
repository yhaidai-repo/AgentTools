/** The text as an `ilike` pattern that finds it anywhere (its own % and _ stay literal). */
export function containing(search: string): string {
  return `%${search.replace(/[\\%_]/g, "\\$&")}%`;
}
