import { chmod, mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentExtensions } from "@agenttools/runtime";

export const CODEX_HOME_PREFIX = "powerloom-gsd-home-";
// Where the Codex CLI looks for a user's skills in its home.
const SKILLS_IN_HOME = join(".agents", "skills");
const SKILL_FOLDER_NAME = /^[a-z0-9][a-z0-9-]*$/;
const SKILL_FILE_NAME = /^[\w.-]+\.md$/;
// Skills that push or open a pull request are a person's step. The CLI loads a mentioned skill itself (a sub-agent's `$gsd-ship` included), where no tool
// policy sees it, so they are not given at all: the Claude run's skills allowlist leaves them to the policy, which a skill the CLI loads by itself escapes.
const PUBLISHING_SKILLS = ["gsd-ship", "gsd-pr-branch"];
const READABLE_FOLDER = 0o755;
const READABLE_FILE = 0o644;

/** What a GSD run on Codex is given in place of the project scope of its worktree: the Codex CLI starts in an empty folder of the runner's own and reads no `AGENTS.md`,
 *  config, hooks or skills of the worktree, so GSD's skills (the install's `.codex/skills`) are copied, right after the install and before the agent can write anything, into a
 *  home folder of the runner's own that the CLI is started with (`.agents/skills`). Plain files only: a link is never followed, and a name that is not only a name is left out.
 *  The install itself stays in the worktree, read-only to the agent and mounted read-only in its sandbox; the skills and workflows are read from there as plain files. */
export async function codexGsdExtensions(worktree: string, root: string = tmpdir()): Promise<AgentExtensions> {
  const home = await mkdtemp(join(root, CODEX_HOME_PREFIX));

  await chmod(home, READABLE_FOLDER);
  await copySkills(join(worktree, ".codex", "skills"), join(home, SKILLS_IN_HOME));

  return { plugins: [], skills: [], agents: {}, settings: {}, cliHome: home };
}

async function copySkills(from: string, to: string): Promise<void> {
  const folders = (await readdir(from, { withFileTypes: true }).catch(() => [])).filter((entry) => entry.isDirectory() && SKILL_FOLDER_NAME.test(entry.name) && !PUBLISHING_SKILLS.includes(entry.name));

  await mkdir(to, { recursive: true, mode: READABLE_FOLDER });
  await Promise.all(folders.map((folder) => copySkill(join(from, folder.name), join(to, folder.name))));
}

async function copySkill(from: string, to: string): Promise<void> {
  const files = (await readdir(from, { withFileTypes: true })).filter((entry) => entry.isFile() && SKILL_FILE_NAME.test(entry.name));

  await mkdir(to, { mode: READABLE_FOLDER });
  await Promise.all(files.map(async (file) => writeFile(join(to, file.name), await readFile(join(from, file.name)), { mode: READABLE_FILE })));
}
