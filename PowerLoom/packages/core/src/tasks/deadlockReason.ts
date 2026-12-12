// A hold the dispatcher gives a task whose open dependency waits for it in return (C# DependencyCycles.DeadlockReason writes it:
// "Deadlock: A waits for B, and B waits for A", and "... through X, Y" for a longer chain). Change both together.
const DEADLOCK = /^Deadlock: ([A-Z]+(?:-\d+)+) waits for ([A-Z]+(?:-\d+)+),/;

export interface Deadlock {
  taskId: string;
  dependencyId: string;
}

/** The task and the dependency a deadlock hold names; null for any other hold. */
export function deadlockOf(reason: string): Deadlock | null {
  const match = DEADLOCK.exec(reason);

  return match ? { taskId: match[1], dependencyId: match[2] } : null;
}
