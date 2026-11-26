import type { z } from "zod";
import type { ActionScriptContext } from "./ActionScriptContext.ts";
import type { Outcome } from "./Outcome.ts";

export interface ActionDefinition<I> {
  input: z.ZodType<I>;
  run(context: ActionScriptContext, input: I): Promise<Outcome<unknown>>;
}
