import type { ConfirmOptions } from "@powerloom/ui";

// The confirm windows of the two ways out of a deadlock hold (DeadlockActions): the task stops waiting, or the item it waits for is deleted.
export function removeDependencyOptions(taskId: string, dependencyId: string): ConfirmOptions {
  return { title: "Remove dependency", message: `${taskId} stops waiting for ${dependencyId}.`, confirmLabel: "Remove dependency" };
}

export function deleteDependencyOptions(dependencyId: string): ConfirmOptions {
  return { title: `Delete ${dependencyId}?`, message: "It is gone from the pages and agents don't create it again.", confirmLabel: "Delete", isDanger: true };
}
