import type { z } from "zod";

// An action as a run's agent is offered it, where the agent's call differs: what it says and what it takes. The same
// `run` takes it, with `ActionContext.callingRun`. A user action's script calls the published form, also in a run.
export interface ActionRunForm<I> {
  description: string;
  input: z.ZodType<I>;
}
