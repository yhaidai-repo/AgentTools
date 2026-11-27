import type { Outcome } from "@powerloom/core";
import { z } from "zod";

// The schema that checks a call's input before the script gets it, from the JSON Schema the built script describes.
export function inputSchemaOf(described: Record<string, unknown>): Outcome<z.ZodObject> {
  try {
    // A registry of its own: an "id" in a described schema would clash in zod's global one at the next load.
    const schema = z.fromJSONSchema(described as z.core.JSONSchema.JSONSchema, { registry: z.registry() });

    if (!(schema instanceof z.ZodObject)) {
      return { ok: false, error: "The action's input must be an object with named fields (z.object in defineAction)." };
    }

    return { ok: true, value: schema };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    return { ok: false, error: `The input's JSON Schema can't be read: ${reason}` };
  }
}
