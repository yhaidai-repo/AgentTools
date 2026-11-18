import type { CommandOutcome } from "./CommandOutcome";

/** Where a review's checks run: a sandbox holding the PR's head tree and its merge-base (base) tree. The engine knows nothing else about it, so tests use a fake. */
export interface CheckHost {
  /** The folders of the two trees in the sandbox. */
  readonly folders: { head: string; base: string };
  /** One check command in `folder` (a repo folder of the sandbox); `command` is the whole shell line, `{files}` already expanded. Never throws: a sandbox that cannot run it answers with no exit code. */
  run(command: string, folder: string, timeoutMs: number): Promise<CommandOutcome>;
  /** Puts the tree back as it was copied in (no build output of an earlier check, which would make the next build incremental and print no warnings). Null when done, else why not. */
  refresh(folder: string): Promise<string | null>;
}
