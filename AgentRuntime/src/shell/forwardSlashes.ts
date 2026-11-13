import { win32 } from "node:path";

/** A Windows path with forward slashes, which Git Bash and git on Windows read as well. */
export function forwardSlashes(path: string): string {
  return path.split(win32.sep).join("/");
}
