import { z } from "zod";
import type { ActionDefinition } from "./models/ActionDefinition.ts";

// The input as JSON Schema: what a caller sends, before defaults and transforms.
export function describeAction<I>(definition: ActionDefinition<I>): string {
  return JSON.stringify({ input: z.toJSONSchema(definition.input, { io: "input", unrepresentable: "any" }) });
}
