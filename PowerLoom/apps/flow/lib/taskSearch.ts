const MAX_LENGTH = 100;

/** The text the address asks to search for: trimmed and held to a sane length; empty for none. */
export function taskSearchOf(requested: string | string[] | undefined): string {
  return (typeof requested === "string" ? requested : "").trim().slice(0, MAX_LENGTH);
}
