/** "2 failed", "1 cancelled" or "1 failed · 1 cancelled": what the Runs tile says besides the count; undefined when every run went well. */
export function runCountsNote(failed: number, cancelled: number): string | undefined {
  const parts = [failed > 0 ? `${failed} failed` : "", cancelled > 0 ? `${cancelled} cancelled` : ""].filter((part) => part !== "");

  return parts.length === 0 ? undefined : parts.join(" · ");
}
