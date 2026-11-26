// The option a question's agent recommends (`data.recommended`), which the answer controls mark; null for none.
export function recommendedOf(data: unknown): string | null {
  const recommended = typeof data === "object" && data !== null ? (data as { recommended?: unknown }).recommended : null;

  return typeof recommended === "string" && recommended.trim() !== "" ? recommended.trim() : null;
}
