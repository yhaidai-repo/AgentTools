const MAX_VALUE_CHARS = 60;

/** What a person is asked to approve, in a line: the input's fields as `name: value`, each value cut short (the whole input is in the question's details). */
export function inputSummary(input: unknown, maxChars: number): string {
  const text = isFieldsObject(input) ? fieldsText(input) : valueText(input);

  return text.length <= maxChars ? text : `${text.slice(0, Math.max(maxChars - 1, 0))}…`;
}

function isFieldsObject(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function fieldsText(input: Record<string, unknown>): string {
  const fields = Object.entries(input).map(([name, value]) => `${name}: ${valueText(value)}`);

  return fields.length > 0 ? fields.join("; ") : "no input";
}

function valueText(value: unknown): string {
  if (value === undefined || value === null) {
    return "none";
  }

  const text = typeof value === "string" ? JSON.stringify(value) : (JSON.stringify(value) ?? String(value));

  return text.length <= MAX_VALUE_CHARS ? text : `${text.slice(0, MAX_VALUE_CHARS - 1)}…`;
}
