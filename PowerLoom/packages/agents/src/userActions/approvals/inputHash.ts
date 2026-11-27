import { createHash } from "node:crypto";

/** The same for two inputs that differ only in the order of their keys. */
export function inputHashOf(input: unknown): string {
  return createHash("sha256").update(JSON.stringify(input, withSortedKeys) ?? "").digest("hex");
}

function withSortedKeys(_key: string, value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return value;
  }

  return Object.fromEntries(Object.entries(value).sort(([left], [right]) => (left < right ? -1 : 1)));
}
