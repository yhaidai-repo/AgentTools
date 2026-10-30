// `{{secret:name}}` is the value; `{{secret:name|basic}}` is a Basic authorization value with the secret as the
// password (how some APIs take their key).
const PLACEHOLDER = /\{\{secret:([A-Za-z0-9._-]+)(?:\|(basic))?\}\}/g;

/** The secret names the texts ask for, each once. */
export function placeholderNames(texts: string[]): string[] {
  const names = texts.flatMap((text) => [...text.matchAll(PLACEHOLDER)].map((match) => match[1]));

  return [...new Set(names)];
}

/** The text with every placeholder replaced by its value (or its Basic form); an unknown name stays as written. */
export function fillPlaceholders(text: string, values: Map<string, string>): string {
  return text.replace(PLACEHOLDER, (placeholder, name: string, form: string | undefined) => {
    const value = values.get(name);

    if (value === undefined) {
      return placeholder;
    }

    return form === "basic" ? `Basic ${basicToken(value)}` : value;
  });
}

// A value that already is a Basic token (base64 of user:password, as some keys are stored) goes as it is; a raw key
// becomes the password of an empty user.
function basicToken(value: string): string {
  return isBasicToken(value) ? value : Buffer.from(`:${value}`, "latin1").toString("base64");
}

function isBasicToken(value: string): boolean {
  if (!/^[A-Za-z0-9+/]+=*$/.test(value) || value.length % 4 !== 0) {
    return false;
  }

  return Buffer.from(value, "base64").toString("latin1").includes(":");
}
