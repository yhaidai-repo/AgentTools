import type { Outcome } from "@powerloom/action-sdk/protocol";

const REPLACEMENT = "[redacted]";
// What a byte cut leaves of a half character.
const BROKEN_CHARACTERS = /�+$/;

export class Redactor {
  private readonly secrets: string[];

  constructor(values: string[]) {
    // A value also shows up escaped when a script prints it as JSON. Longest first, so a value inside another leaves no rest.
    const written = values.filter((value) => value !== "").flatMap((value) => [value, JSON.stringify(value).slice(1, -1)]);

    this.secrets = [...new Set(written)].sort((first, second) => second.length - first.length);
  }

  /** The value as JSON with its secrets replaced, or null when it holds none. */
  redactedJson(value: unknown): string | null {
    const written = JSON.stringify(value) ?? "";
    // Both passes are needed: a string escapes differently once serialized, and a number is no string to replace in.
    const redacted = this.text(JSON.stringify(this.value(value)) ?? "");

    return redacted === written ? null : redacted;
  }

  text(text: string): string {
    return this.secrets.reduce((redacted, secret) => redacted.replaceAll(secret, REPLACEMENT), text);
  }

  /** For text cut at a size limit, which may end in the first part of a secret. */
  cutText(text: string): string {
    const redacted = this.text(text).replace(BROKEN_CHARACTERS, "");
    const partial = Math.max(0, ...this.secrets.map((secret) => startLengthAtEnd(redacted, secret)));

    return redacted.slice(0, redacted.length - partial);
  }

  outcome(outcome: Outcome<unknown>): Outcome<unknown> {
    return outcome.ok ? { ok: true, value: this.value(outcome.value) } : { ok: false, error: this.text(outcome.error) };
  }

  private value(value: unknown): unknown {
    if (typeof value === "string") {
      return this.text(value);
    }

    if (Array.isArray(value)) {
      return value.map((item) => this.value(item));
    }

    if (value !== null && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [this.text(key), this.value(item)]));
    }

    return value;
  }
}

// How many characters at the end of the text are the start of the secret.
function startLengthAtEnd(text: string, secret: string): number {
  let length = Math.min(secret.length - 1, text.length);

  while (length > 0 && !text.endsWith(secret.slice(0, length))) {
    length--;
  }

  return length;
}
