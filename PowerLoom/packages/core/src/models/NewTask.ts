import type { RunConfigInput } from "../runConfig";
import type { RunModelEffort } from "./RunModelEffort";

// A task the user creates for an agent type (the Tasks page's New task): PowerLoom checks it against its type.
export interface NewTask {
  vault: string;
  type: string;
  title: string;
  description: string;
  /** The PBI as typed (id or ADO link); the types that need one refuse without it. */
  pbi: string | null;
  repos: string[];
  /** What the run may create and whether it waits for approval (`data.runConfig`); left out: the defaults. */
  runConfig?: RunConfigInput | null;
  /** The task's place in the dispatch order, 1 (highest) to 5; left out: none. */
  priority?: number | null;
  /** The model its runs use instead of the agent's (`data.runModel`, a catalog model); left out: the agent's. */
  model?: string | null;
  /** The effort with `model`; left out: the agent's own on the same provider. */
  effort?: RunModelEffort | null;
  /** A checkout on this PC under the repos folder that Better Review and Autotest read read-only (`data.pcCheckout`); left out: none. */
  pcCheckout?: string | null;
  /** The flow that runs it next: the task goes to the flow's first agent and waits, blocked, until that flow starts (never the
   *  dispatcher on its own). */
  flowId?: string | null;
}
