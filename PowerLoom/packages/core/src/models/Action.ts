import type { z } from "zod";
import type { ActionContext } from "./ActionContext";
import type { ActionDeclares } from "./ActionDeclares";
import type { ActionEffect } from "./ActionEffect";
import type { Outcome } from "./Outcome";

// One user action with a contract: a stable name, a description and a validated input. The web's actions and the MCP
// server run it, so each change or read happens in one place. Expected failures come back as Outcome errors.
export interface Action<I, O> {
  name: string;
  description: string;
  input: z.ZodType<I>;
  /** What the command does to PowerLoom; a plain write when left out (see ActionEffect). */
  effect?: ActionEffect;
  /** A person says yes before it runs; not needed when left out. */
  needsPersonYes?: boolean;
  /** What a user action's script may reach; the built-ins, which run inside PowerLoom, leave it out. */
  declares?: ActionDeclares;
  run(context: ActionContext, input: I): Promise<Outcome<O>>;
}
