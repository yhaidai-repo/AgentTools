import type { SessionOutput } from "./SessionOutput";

/** A process started to keep running after the call (a dev server, a watcher): read it with writeStdin (empty chars), stop it with stopBackground. */
export interface BackgroundStarted extends SessionOutput {
  /** Where its output is kept in the sandbox, to read with tail or grep. */
  outputFile: string;
  /** Its process group id, for `kill -- -<pgid>` from the shell. */
  pgidFile: string;
}
