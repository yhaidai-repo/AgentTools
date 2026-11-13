import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { AGENT_WORKING_FOLDERS } from "./agentWorkingFiles";

const BEGIN = "# powerloom: the run's working files, never part of a change";
const END = "# powerloom: end";

/** Lists the run's working folders in the clone's `info/exclude`, which every worktree of the clone reads, so `git add` and
 *  `git status` leave them alone wherever a run puts them. Only untracked files are hidden by it: a file the repo tracks is
 *  not affected, and the check of what a commit or a branch adds (agentFilesAdded) is the one that counts. The block is added
 *  once and rewritten when the folders change; the rest of the file is kept. The file is replaced by a rename of a temp file
 *  of its own name, so two runs acquiring the same repo never write the same temp file. `gitDir` is the clone's `.git`. */
export async function excludeAgentFiles(gitDir: string): Promise<void> {
  const file = join(gitDir, "info", "exclude");
  const current = await readFile(file, "utf8").catch(() => "");
  const next = withBlock(current);

  if (next === current) {
    return;
  }

  const temp = `${file}.${randomUUID()}.tmp`;

  await mkdir(dirname(file), { recursive: true });
  await writeFile(temp, next, "utf8");
  await rename(temp, file);
}

function withBlock(current: string): string {
  const block = [BEGIN, ...AGENT_WORKING_FOLDERS.map((folder) => `/${folder}/`), END].join("\n");
  const start = current.indexOf(BEGIN);
  const end = current.indexOf(END);

  if (start >= 0 && end > start) {
    return `${current.slice(0, start)}${block}${current.slice(end + END.length)}`;
  }

  const separator = current === "" || current.endsWith("\n") ? "" : "\n";

  return `${current}${separator}${block}\n`;
}
