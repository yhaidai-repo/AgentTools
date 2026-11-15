// A task after one of its dependencies was removed: what it still depends on and its status.
export interface RemovedTaskDependency {
  itemId: string;
  dependsOn: string[];
  status: string;
}
