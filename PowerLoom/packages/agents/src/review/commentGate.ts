export function commentGate(blocking: number | string): string {
  return `Merge approval blocked: ${blocking} unresolved blocker or major review comment(s). Resolve or explicitly withdraw them before approval; minor and nit comments are suggestions and do not block.`;
}
