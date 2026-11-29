// PowerLoom answers a second Cancel of the same execution with a refusal that says it is already cancelled; for the person who clicked
// twice, or whose tab was behind, that is what they wanted, so it counts as done. Any other status ("already done") is still a refusal.
export function isAlreadyCancelled(error: string): boolean {
  return /^Execution \S+ is already cancelled\.$/.test(error);
}
