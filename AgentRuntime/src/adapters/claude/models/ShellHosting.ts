import type { ShellHost } from "../../../models/ShellHost";

// Where a run's shell commands go: `host` runs every allowed one (its sandbox). A run with the shell grant and no host has no
// shell (`required`), unless the runner's own is allowed (AGENT_SHELL_LOCAL=1), which cleanShellCall then protects.
export interface ShellHosting {
  host?: ShellHost | null;
  required?: boolean;
}
