import { randomBytes } from "node:crypto";
import type Docker from "dockerode";
import { generalImage } from "@powerloom/sandbox";

export const CACHE_ROOT = "/repo-cache";
export const WORKTREE = `${CACHE_ROOT}/.worktrees/team/app/feature-1`;
export const CHECKOUT = `${CACHE_ROOT}/team/app`;
export const COMMON_DIR = `${CHECKOUT}/.git`;
export const OBJECTS_DIR = `${COMMON_DIR}/objects`;
export const ADMIN_DIR = `${COMMON_DIR}/worktrees/feature-1`;
export const RUN_REPO = `${CACHE_ROOT}/.runs/team/app/run-1`;

// A repo cache as the runner leaves it, in a throwaway volume: a clone, two worktrees (feature-1 is the run's, other is another branch's) and the
// control folders in the run's. The shared clone stays root's; only the worktree is the sandbox user's.
const CACHE_SCRIPT = `
set -e
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
git config --global --add safe.directory '*'
mkdir -p ${CACHE_ROOT}/team ${CACHE_ROOT}/.worktrees/team/app
git init -q -b main ${CHECKOUT}
cd ${CHECKOUT}
echo hello > readme.txt
git add -A
git commit -q -m base
git worktree add -q -b feature-1 ${WORKTREE}
git worktree add -q -b other ${CACHE_ROOT}/.worktrees/team/app/other
mkdir -p ${WORKTREE}/.claude ${WORKTREE}/.codex ${WORKTREE}/.agents
echo '{}' > ${WORKTREE}/.claude/settings.json
echo '*' | tee ${WORKTREE}/.claude/.gitignore ${WORKTREE}/.codex/.gitignore ${WORKTREE}/.agents/.gitignore > /dev/null
chown -R 1000:1000 ${WORKTREE}
`;

// What the runner's RunRepos.open makes: the run's own git dir, an alternate to the shared objects, its config and hooks the runner's.
const RUN_REPO_SCRIPT = `
set -e
mkdir -p ${CACHE_ROOT}/.runs/team/app
git init -q --bare --template= ${RUN_REPO}
for setting in core.bare=false core.hooksPath=/dev/null core.fsmonitor=false gc.auto=0; do git config --file ${RUN_REPO}/config "\${setting%%=*}" "\${setting#*=}"; done
mkdir -p ${RUN_REPO}/hooks ${RUN_REPO}/objects/info ${RUN_REPO}/refs/heads
echo ${OBJECTS_DIR} > ${RUN_REPO}/objects/info/alternates
echo 'ref: refs/heads/feature-1' > ${RUN_REPO}/HEAD
git -c safe.directory='*' -C ${CHECKOUT} rev-parse feature-1 > ${RUN_REPO}/refs/heads/feature-1
cp ${ADMIN_DIR}/index ${RUN_REPO}/index
echo "gitdir: ${RUN_REPO}" > ${WORKTREE}/.git
chown -R 1000:1000 ${RUN_REPO}
chown 0:0 ${RUN_REPO}/config ${RUN_REPO}/hooks
`;

// What the runner's prepare step does on top: the control paths are root's again (the mounts make them read-only either way).
const ROOT_OWNS_CONTROL_PATHS = `
chown -R 0:0 ${WORKTREE}/.claude ${WORKTREE}/.codex ${WORKTREE}/.agents ${WORKTREE}/.git
`;

// A throwaway volume that stands for the repo-cache volume; `run` fills and inspects it as root, with the volume at /repo-cache.
export class WorktreeVolume {
  // SANDBOX_IT_VOLUME: a volume the test's own container has mounted at /repo-cache (a test that runs in the runner's image); its owner removes it.
  readonly name = process.env.SANDBOX_IT_VOLUME || `powerloom-it-cache-${randomBytes(4).toString("hex")}`;

  constructor(private readonly docker: Docker, private readonly image: string = generalImage().image) {}

  /** `controlPathsOfRoot`: as the runner leaves them (root's); else the sandbox user owns them too, the worst case for the read-only mounts. `withRunRepo`: false
   *  leaves the run's git dir to the test (a test that runs the runner's own code makes it). */
  async create(controlPathsOfRoot = false, withRunRepo = true): Promise<void> {
    await this.docker.createVolume({ Name: this.name });
    await this.run(CACHE_SCRIPT + (withRunRepo ? RUN_REPO_SCRIPT : "") + (controlPathsOfRoot ? ROOT_OWNS_CONTROL_PATHS : ""));
  }

  async run(script: string): Promise<string> {
    const container = await this.docker.createContainer({
      Image: this.image,
      User: "0:0",
      Tty: true,
      Cmd: ["sh", "-c", script],
      HostConfig: { Mounts: [{ Type: "volume", Source: this.name, Target: CACHE_ROOT }] },
    });

    try {
      await container.start();

      const finished = await container.wait();
      const logs = String(await container.logs({ stdout: true, stderr: true }));

      if (finished.StatusCode !== 0) {
        throw new Error(`the volume script failed (${finished.StatusCode}): ${logs}`);
      }

      return logs;
    } finally {
      await container.remove({ force: true, v: true });
    }
  }

  async remove(): Promise<void> {
    if (!process.env.SANDBOX_IT_VOLUME) {
      await this.docker.getVolume(this.name).remove({ force: true });
    }
  }
}
