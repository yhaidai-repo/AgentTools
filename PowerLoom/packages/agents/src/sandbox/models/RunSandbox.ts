import type { SandboxInfo } from "@powerloom/sandbox";

// The run's sandbox as its tools share it: none until sandbox_open, the repos copied in so far, and the repos whose
// packages a restore has fetched into it (tried, whether or not every step worked), and whether it holds files copied from attachments.
export interface RunSandbox {
  info: SandboxInfo | null;
  repos: string[];
  restored: string[];
  /** An attachment was copied into the sandbox as bytes: what commands print from now on carries the untrusted-data note. */
  hasCopies: boolean;
}
