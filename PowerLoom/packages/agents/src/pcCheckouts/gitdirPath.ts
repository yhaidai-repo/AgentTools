import { containerPathOf, type HostFolder } from "@powerloom/core";
import { isAbsolute, relative, resolve } from "node:path";

const GITDIR_LINE = /^gitdir:\s*(.+?)\s*$/m;
const WINDOWS_PATH = /^[A-Za-z]:[\\/]/;

/** The git dir a worktree's `.git` file names (`gitdir: D:/Projects/App/.git/worktrees/x`), as this container reads it: a PC path through the repos mount, a
 *  relative one from the checkout. Null when the file names none, or a folder outside the mount. */
export function containerGitDir(gitFileText: string, checkout: string, folder: HostFolder): string | null {
  const named = GITDIR_LINE.exec(gitFileText)?.[1];

  return named ? containerPathIn(named, checkout, folder) : null;
}

/** A path git wrote in a checkout's admin files (a gitdir, a commondir) as this container reads it: a PC path under the repos folder through the mount, a relative
 *  one from `from`. Null for a PC path outside the repos folder and for anything outside the mount. */
export function containerPathIn(path: string, from: string, folder: HostFolder): string | null {
  const throughMount = containerPathOf(path, [folder]);

  if (throughMount !== null) {
    return throughMount;
  }

  if (WINDOWS_PATH.test(path)) {
    return null;
  }

  const resolved = resolve(from, path);

  return isInsideMount(resolved, folder.mount) ? resolved : null;
}

/** Whether a container path is the repos mount or inside it (`..` and other roots are not). */
export function isInsideMount(path: string, mount: string): boolean {
  const inside = relative(resolve(mount), resolve(path));

  return !inside.startsWith("..") && !isAbsolute(inside);
}
