// What an execution's open tasks say about it, for its display state (the stored status stays "running" for the engine
// while it waits): an agent's run works now, a task an agent can start, the person's task it waits on, and why the other
// open agent tasks are held.
export interface ExecutionAttention {
  runInProgress: boolean;
  startable: boolean;
  /** The first open task assigned to a person (a human task or a question); null while none is open. */
  waitingForItemId: string | null;
  /** The dispatcher's reasons on held agent tasks, each once, without the "Waiting for you" ones (waitingForItemId says those). */
  heldReasons: string[];
}
