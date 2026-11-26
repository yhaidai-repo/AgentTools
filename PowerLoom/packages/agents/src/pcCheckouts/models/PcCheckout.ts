import type { PcWorkTree } from "@agenttools/runtime";

/** A person's checkout as this container reads it under the repos mount: its files, the git dir that holds its branches (`commonDir`, the main checkout's
 *  `.git`), the branch it is on (null when detached) and the PC path the task gave. */
export interface PcCheckout extends PcWorkTree {
  hostPath: string;
  commonDir: string;
  branch: string | null;
}
