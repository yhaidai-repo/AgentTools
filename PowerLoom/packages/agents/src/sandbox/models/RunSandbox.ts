import type { SandboxInfo } from "@powerloom/sandbox";

// The run's sandbox as its tools share it: none until sandbox_open, the repos copied in so far, and the repos whose
// packages a restore has fetched into it (tried, whether or not every step worked), and whether it holds files copied from attachments.
export interface RunSandbox {
  info: SandboxInfo | null;
  repos: string[];
  restored: string[];
  /** The repos that have a folder of their own at /workspace/<name> (copied in; a mounted worktree has none unless its repo has sibling repos, which are built from a copy). */
  copied: string[];
  /** An attachment was copied into the sandbox as bytes: what commands print from now on carries the untrusted-data note. */
  hasCopies: boolean;
  /** One line per submodule of a copied repo: copied from the repo cache, or left empty. */
  submoduleNotes: string[];
}
