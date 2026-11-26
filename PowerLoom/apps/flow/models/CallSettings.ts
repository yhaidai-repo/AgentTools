import type { FlowWorkerMode } from "@powerloom/core/src/models/FlowWorkerMode";

/** The limits of a call out of an orchestrated flow's entry, as its connection saves them; one left out takes its default. */
export type CallSettings = {
  maxCalls?: number;
  mode?: FlowWorkerMode;
};
