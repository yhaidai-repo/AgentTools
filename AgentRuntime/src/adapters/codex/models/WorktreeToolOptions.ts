import type { FileHost } from "../../../models/FileHost";
import type { ShellHost } from "../../../models/ShellHost";
import type { ShellRoute } from "../../../models/ShellRoute";
import type { ToolPolicy } from "../../../models/ToolPolicy";

// What the run's worktree tools need: the folder they work in (the worktree, as the sandbox mounts it), which of them the run is granted, the policy every
// call passes first, and where the file and shell calls go. Neither host set means the tool is refused: nothing runs in the runner.
export interface WorktreeToolOptions {
  cwd: string;
  read: boolean;
  edit: boolean;
  shell: boolean;
  policy: ToolPolicy;
  signal: AbortSignal;
  files: FileHost | null;
  host: ShellHost | null;
  /** Builds and tests the host runs in its own way, before the policy (see ShellRoute). */
  route: ShellRoute | null;
}
