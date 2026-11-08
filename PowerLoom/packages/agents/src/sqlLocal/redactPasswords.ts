// A password written into a script or a connection string: the key, then a quoted value (possibly cut off before its
// closing quote) or a bare one up to `;`, a space or a quote.
const PASSWORD = /(\b(?:password|pwd)\b["']?\s*[=:]\s*)(N?'(?:[^']|'')*(?:'|$)|"[^"]*(?:"|$)|[^;\s'"]*)/gi;

export const REDACTED = "***";

// The text with every password value replaced, for what the journal shows of a logged request.
export function redactPasswords(text: string): string {
  return text.replace(PASSWORD, (_match, key: string) => `${key}${REDACTED}`);
}
