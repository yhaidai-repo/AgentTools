import type { RunSandboxHandle } from "./RunSandboxHandle";

const BUNDLE_FILE = "/workspace/.out/run.bundle";
const MAKE_TIMEOUT_MS = 120_000;
// The most a run's commits may weigh as a bundle; a bigger one is not taken.
export const MAX_BUNDLE_BYTES = 256 * 1024 * 1024;

/** Makes, in the run's sandbox, the bundle of the run's own branch since the commit it started at, and brings it out. The bundle is made by the
 *  sandbox's git on the run's git dir, named explicitly (`--git-dir`), not found through the worktree's `.git` file: that file names the shared clone's
 *  admin dir again once the run is over. The runner only verifies and fetches the file (RunRepos.import). */
export class RunBundler {
  constructor(private readonly handle: RunSandboxHandle) {}

  /** True when the bundle was made and is now at `destination`; false when the branch has no commit since `base`. A failure throws. */
  async make(branch: string, base: string, worktree: string, runRepo: string, destination: string): Promise<boolean> {
    const answer = await this.handle.run({ command: bundleScript(branch, base, runRepo), cwd: worktree, timeoutMs: MAKE_TIMEOUT_MS, plain: true });

    if (!answer.ok) {
      throw new Error(answer.message);
    }

    if (answer.value.output.trim().endsWith("NOTHING")) {
      return false;
    }

    if (!answer.value.output.trim().endsWith("MADE")) {
      throw new Error(`The run's bundle could not be made in its sandbox: ${answer.value.output.slice(0, 300)}`);
    }

    const taken = await this.handle.download(BUNDLE_FILE, destination, MAX_BUNDLE_BYTES);

    if (!taken.ok) {
      throw new Error(taken.message);
    }

    return true;
  }
}

function bundleScript(branch: string, base: string, runRepo: string): string {
  const ref = quoted(`refs/heads/${branch}`);
  const git = `git --git-dir=${quoted(runRepo)}`;

  return [
    `tip=$(${git} rev-parse --verify -q ${ref} || true)`,
    `if [ -z "$tip" ] || [ "$tip" = ${quoted(base)} ]; then echo NOTHING; exit 0; fi`,
    `mkdir -p /workspace/.out && rm -f ${BUNDLE_FILE} && ${git} bundle create ${BUNDLE_FILE} ${ref} ${quoted(`^${base}`)} >/dev/null 2>&1 && echo MADE`,
  ].join("\n");
}

function quoted(text: string): string {
  return `'${text.replace(/'/g, "'\\''")}'`;
}
