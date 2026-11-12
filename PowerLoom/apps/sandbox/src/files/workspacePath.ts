import { posix } from "node:path";
import { WORKSPACE } from "@powerloom/sandbox";
import type { Outcome } from "../models/Outcome";

/** An agent's path as an absolute path inside the workspace (or another of the sandbox's `roots`, the run's worktree): relative paths are below the first root, nothing may leave the roots. */
export function workspacePath(path: string, roots: readonly string[] = [WORKSPACE]): Outcome<string> {
  if (path.includes("\0") || path.trim().length === 0) {
    return { ok: false, reason: `"${path}" is not a path` };
  }

  const absolute = posix.normalize(posix.isAbsolute(path) ? path : posix.join(roots[0], path));
  const resolved = absolute.length > 1 ? absolute.replace(/\/+$/, "") : absolute;
  const isInside = roots.some((root) => resolved === root || resolved.startsWith(`${root}/`));

  return isInside ? { ok: true, value: resolved } : { ok: false, reason: `${path} is outside ${roots.join(" and ")}: only files there can be changed` };
}
