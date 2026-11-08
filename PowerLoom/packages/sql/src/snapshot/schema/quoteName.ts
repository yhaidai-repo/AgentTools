export function quoteName(name: string): string {
  return `[${name.replace(/]/g, "]]")}]`;
}
