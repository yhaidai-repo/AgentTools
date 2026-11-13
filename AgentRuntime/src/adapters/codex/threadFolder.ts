import { chmod, mkdir, mkdtemp } from "node:fs/promises";
import { join } from "node:path";

const THREADS = "threads";
const OWNER_ONLY = 0o700;

/** A new empty working folder for a Codex thread, below the runtime's own Codex home (owner-only, never `/tmp`, which anyone may write): the CLI reads skills of its working
 *  folder and of the folders above it up to a project root, so no folder above this one may be one a run or an agent can make. */
export async function threadFolder(codexHome: string): Promise<string> {
  const parent = join(codexHome, THREADS);

  await mkdir(parent, { recursive: true, mode: OWNER_ONLY });
  await chmod(parent, OWNER_ONLY);

  return mkdtemp(join(parent, "run-"));
}
