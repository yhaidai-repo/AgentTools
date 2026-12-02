const CHECKPOINT_PREFIX = "checkpoint:";

interface NamedTask {
  name?: string | null;
  type?: string | null;
}

/** The name a plan task is shown and stored under: its own, or a label made from its type (GSD gives checkpoint tasks no name) or its place in the plan. */
export function planTaskName(task: NamedTask, index: number): string {
  const name = task.name?.trim();

  if (name) {
    return name;
  }

  return isCheckpoint(task) ? checkpointLabel(task.type as string) : `Task ${index + 1}`;
}

function isCheckpoint(task: NamedTask): boolean {
  return task.type?.startsWith(CHECKPOINT_PREFIX) === true;
}

function checkpointLabel(type: string): string {
  const kind = type.slice(CHECKPOINT_PREFIX.length).replace(/-/g, " ").trim();

  return kind ? `Checkpoint: ${kind}` : "Checkpoint";
}
