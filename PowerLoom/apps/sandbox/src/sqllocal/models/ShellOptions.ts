import type { Readable } from "node:stream";

export interface ShellOptions {
  /** The container's own user when absent. */
  user?: string;
  /** Variables for this process only. */
  env?: string[];
  /** Sent to the process's stdin, then closed; without it stdin is not attached. */
  stdin?: Readable | Buffer;
  /** The stream is destroyed after this long if the process hasn't ended. */
  deadlineMs: number;
}
