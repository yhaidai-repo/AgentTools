// A task after one of its dependencies was removed: what it still depends on, its status and what holds it (as task_get shows).
export interface RemovedTaskDependency {
  itemId: string;
  dependsOn: string[];
  status: string;
  heldBy: string[];
}
