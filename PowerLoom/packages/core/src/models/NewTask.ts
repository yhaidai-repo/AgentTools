import type { RunConfigInput } from "../runConfig";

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
  /** The flow that runs it next: the task goes to the flow's first agent and waits, blocked, until that flow starts (never the
   *  dispatcher on its own). */
  flowId?: string | null;
}
