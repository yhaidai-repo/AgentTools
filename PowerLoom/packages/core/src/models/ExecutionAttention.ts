import type { PersonItem } from "./PersonItem";

// What an execution's open tasks say about it, for its display state (the stored status stays "running" for the engine
// while it waits): an agent's run works now, a task an agent can start, the person's task it waits on, and why the other
// open agent tasks are held or an agent task is blocked.
export interface ExecutionAttention {
  /** An agent run of one of its tasks is active now (not merely a task marked in progress). */
  runInProgress: boolean;
  /** An open agent task that nothing holds and nothing it depends on is still open: the dispatcher starts it. */
  startable: boolean;
  /** The first of waitingFor; null while no agent task waits for a person's item. */
  waitingForItemId: string | null;
  /** Every open question or human task one of its open or blocked agent tasks waits for, each once; an open item no task waits for is not one. Left out: none. */
  waitingFor?: PersonItem[];
  /** The reasons on held (open) or blocked agent tasks, each once, without the "Waiting for you" ones (waitingForItemId says those). */
  heldReasons: string[];
  /** Open work, but no run, nothing startable, nobody to wait for and no reason: it is stuck (KI-013), not running. */
  isStalled?: boolean;
  /** An agent got a task a moment ago and its run is not active yet; left out otherwise. */
  isStarting?: boolean;
}
