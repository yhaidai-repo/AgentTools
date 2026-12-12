// The commit the run started from and the shared clone's object store (read-only in the sandbox) that holds it: what a nested agent folder is compared with.
export interface StartCommit {
  commit: string;
  objectsDir: string;
}
