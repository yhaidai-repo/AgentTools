export function commentGate(count: number | string): string {
  return `Merge approval blocked: ${count} unresolved review comment(s), including nits. Resolve or explicitly withdraw them before approval.`;
}
