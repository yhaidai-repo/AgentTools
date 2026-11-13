import { posix } from "node:path";
import type Docker from "dockerode";
import type { SandboxWorktree } from "@powerloom/sandbox";
import type { Outcome } from "../models/Outcome";
import type { SandboxConfig } from "../models/SandboxConfig";

const CONTROL_FOLDERS = [".claude", ".codex", ".agents"];
const POINTER_FILE = ".git";
const READ_ONLY_IN_RUN_REPO = ["config", "hooks"];
const RUNS_FOLDER = ".runs";

/** The run's worktree, its own git dir and the shared object store (read-only) as mounts of the repo-cache volume, at the same paths as on the
 *  runner. Nothing else of the shared clone is mounted: not its config, refs, logs, packed-refs or worktree admin dirs. */
export function worktreeMounts(config: SandboxConfig, worktree: SandboxWorktree): Outcome<Docker.MountSettings[]> {
  const root = config.worktreeRoot;
  const volume = config.worktreeVolume;
  const refusal = refusalOf(root, volume, worktree);

  if (refusal || !volume) {
    return { ok: false, reason: refusal ?? "" };
  }

  const mount = (path: string, readOnly: boolean) => volumeMount(volume, root, path, readOnly || worktree.readOnly === true);
  const { path, runRepo, objectsDir } = worktree;

  return {
    ok: true,
    value: [
      mount(path, false),
      ...CONTROL_FOLDERS.map((name) => mount(posix.join(path, name), true)),
      mount(posix.join(path, POINTER_FILE), true),
      mount(runRepo, false),
      ...READ_ONLY_IN_RUN_REPO.map((name) => mount(posix.join(runRepo, name), true)),
      mount(objectsDir, true),
    ],
  };
}

function volumeMount(volume: string, root: string, path: string, readOnly: boolean): Docker.MountSettings {
  // The typings of dockerode's VolumeOptions lack the optional parts of the Docker API.
  const volumeOptions = { NoCopy: true, Subpath: path.slice(root.length + 1) };

  return { Type: "volume", Source: volume, Target: path, ReadOnly: readOnly, VolumeOptions: volumeOptions } as unknown as Docker.MountSettings;
}

function refusalOf(root: string, volume: string | null, worktree: SandboxWorktree): string | null {
  if (!volume) {
    return "This sandbox service has no worktree volume (SANDBOX_WORKTREE_VOLUME): a run's worktree cannot be mounted.";
  }

  const { path, runRepo, objectsDir } = worktree;
  const outside = [path, runRepo, objectsDir].find((candidate) => !isBelow(root, candidate));

  if (outside !== undefined) {
    return `${outside} is not a normalized absolute path below ${root}: only the repo cache can be mounted.`;
  }

  if (!runRepo.startsWith(`${root}/${RUNS_FOLDER}/`) || posix.basename(objectsDir) !== "objects" || posix.basename(posix.dirname(objectsDir)) !== ".git") {
    return "The run's git dir must be below <root>/.runs/, and the object store must be <repo>/.git/objects of the shared clone.";
  }

  const isOverlapping = overlap(path, runRepo) || overlap(path, objectsDir) || overlap(objectsDir, runRepo) || path.startsWith(`${root}/${RUNS_FOLDER}/`);

  return isOverlapping ? "The worktree, the run's git dir and the object store overlap." : null;
}

function overlap(first: string, second: string): boolean {
  return first === second || isBelow(first, second) || isBelow(second, first);
}

function isBelow(root: string, path: string): boolean {
  return !path.includes("\0") && posix.isAbsolute(path) && posix.normalize(path) === path && path.startsWith(`${root}/`) && !path.endsWith("/");
}
