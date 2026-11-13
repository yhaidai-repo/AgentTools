import { posix } from "node:path";
import type { WorktreeTarget } from "./models/WorktreeTarget";

// GSD's Codex skills name its tools as `$HOME/.codex/gsd-core/...`; the sandbox links that folder to the worktree's read-only copy (the shell host does, on
// every command), so the file tools read the same copy there.
const GSD_HOME_FORM = /^(?:~|\$HOME|\$\{HOME\})\/(\.codex\/gsd-core)(?=\/|$)/;

export function worktreeTarget(root: string, path: string): WorktreeTarget {
  const given = path.replace(GSD_HOME_FORM, `${root}/$1`);
  const absolute = posix.normalize(posix.isAbsolute(given) ? given : posix.join(root, given));
  const relative = posix.relative(root, absolute);
  const isOutside = relative === ".." || relative.startsWith("../");

  return { absolute, forPolicy: isOutside ? absolute : relative === "" ? "." : relative };
}
