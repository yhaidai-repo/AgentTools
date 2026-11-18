// One area of a repo that has its own solution (KI-020: PVS.Internal's root solution lists no Signals projects; Signals has `Signals/PVS.Signals.sln`):
// the folder it lives in, the solution or project sandbox_restore fetches packages for, and the area's own build and test commands.
export interface RepoArea {
  name: string;
  /** The area's folder, relative to the repo's root, e.g. `Signals`: files under it are built and tested with this area's commands. */
  folder: string;
  /** The solution, project or folder (relative to the repo's root) that sandbox_restore restores for this area, e.g. `Signals/PVS.Signals.sln`. */
  restore: string | null;
  build: string | null;
  test: string | null;
}
