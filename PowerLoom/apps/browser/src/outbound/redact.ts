const REDACTED = "<secret>";
// Shorter values would turn ordinary words of an answer into <secret>.
const MIN_REDACTED_LENGTH = 4;

// Every known value of 4+ characters: a page or an API echoing a key must not reach the agent.
export function redact(text: string, values: string[]): string {
  return values.filter((value) => value.length >= MIN_REDACTED_LENGTH).reduce((current, value) => current.split(value).join(REDACTED), text);
}
