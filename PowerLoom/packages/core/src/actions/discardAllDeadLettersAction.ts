import { z } from "zod";
import type { Action } from "../models/Action";
import { mapOutcome } from "./mapOutcome";

export const discardAllDeadLettersAction: Action<Record<string, never>, { count: number }> = {
  name: "deadletter.discardAll",
  effect: "destructive",
  description: "Drop every dead letter for good, in one step: what those messages would have done never happens, and none can be replayed afterwards. Confirm with the user first, naming how many there are (status_get: messaging.deadLetters); deadletter_discard drops a single one.",
  input: z.object({}),
  async run(context) {
    return mapOutcome(await context.powerloom.discardAllDeadLetters(), (count) => ({ count }));
  },
};
