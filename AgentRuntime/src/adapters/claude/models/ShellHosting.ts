import type { ShellHost } from "../../../models/ShellHost";

// Where a run's shell commands go: `host` runs every allowed one (its sandbox). A run with the shell grant and no host has no
// shell (`required`): the runner never runs an agent's command.
export interface ShellHosting {
  host?: ShellHost | null;
  required?: boolean;
}
