import type { Outcome } from "@powerloom/action-sdk/protocol";
import { MAX_SCHEMA_BYTES } from "./constants";
import { parsedJson } from "./parsedJson";

// The input schema a bundle run with `--describe` prints last, after whatever the script printed itself.
export function describedSchema(stdout: string): Outcome<Record<string, unknown>> {
  const lastLine = stdout.trim().split("\n").at(-1) ?? "";
  const input = (parsedJson(lastLine) as { input?: unknown } | null | undefined)?.input;

  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, error: "The bundle didn't describe its input: the entry must call defineAction." };
  }

  if (Buffer.byteLength(JSON.stringify(input)) > MAX_SCHEMA_BYTES) {
    return { ok: false, error: `The input's JSON Schema is larger than ${MAX_SCHEMA_BYTES} bytes: describe a smaller input.` };
  }

  return { ok: true, value: input as Record<string, unknown> };
}
