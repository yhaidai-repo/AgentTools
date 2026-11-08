// A pattern is a name where `*` stands for any text, compared without regard to case: `app.*`,
// `*.CreatedByUserId`. Used for tables (`schema.table`) and columns (`schema.table.column`) alike.
export function patternMatches(pattern: string, name: string): boolean {
  const source = pattern.split("*").map(escapeRegex).join(".*");

  return new RegExp(`^${source}$`, "i").test(name);
}

export function matchesAny(patterns: string[], name: string): boolean {
  return patterns.some((pattern) => patternMatches(pattern, name));
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
