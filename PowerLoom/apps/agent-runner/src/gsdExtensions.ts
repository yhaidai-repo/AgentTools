import { chmod, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readWorktreeText, type AgentExtensions, type SubagentDefinition } from "@agenttools/runtime";
import { CODEX_HOME_PREFIX } from "./codexGsdExtensions";
import { parseSubagent } from "./subagentFile";

const PLUGIN_NAME = "gsd";
const PLUGIN_PREFIX = "powerloom-gsd-plugin-";
// A run lasts at most hours; a folder older than this belongs to a run that is gone.
const SWEEP_AGE_MS = 6 * 60 * 60 * 1000;
const MARKDOWN = /^[\w.-]+\.md$/;
const SETTINGS_FILE = ".claude/settings.local.json";
const READABLE_FOLDER = 0o755;
const READABLE_FILE = 0o644;

/** What a GSD run gets in place of the project scope of its worktree (the CLI loads no `.claude` of the worktree for it, so no folder the agent can write can
 *  name a hook): GSD's commands as a local plugin in a folder of the runner's own, its sub-agents by name, and the allowed hooks and permissions of the
 *  installer's `settings.local.json`. Called right after the install, before the control files are locked and before the agent can write anything. The
 *  hooks still run the scripts in the worktree's top-level `.claude`, which is the runner's and read-only to the agent. */
export async function gsdExtensions(worktree: string, pluginRoot: string = tmpdir()): Promise<AgentExtensions> {
  const claude = join(worktree, ".claude");
  const plugin = await makePlugin(join(claude, "commands"), pluginRoot);
  const agents = await subagentsIn(join(claude, "agents"));

  return { plugins: [plugin], skills: await commandsOf(plugin), agents, settings: await settingsOf(worktree) };
}

/** Removes the plugin folders (and the Codex runs' home folders) that runners left in `pluginRoot` and older than `maxAgeMs` (a run that was cut off never removed its own). */
export async function sweepGsdExtensions(pluginRoot: string = tmpdir(), maxAgeMs: number = SWEEP_AGE_MS): Promise<number> {
  const names = (await readdir(pluginRoot).catch(() => [])).filter((name) => name.startsWith(PLUGIN_PREFIX) || name.startsWith(CODEX_HOME_PREFIX));
  const old = await Promise.all(names.map(async (name) => ((await stat(join(pluginRoot, name)).catch(() => null))?.mtimeMs ?? Date.now()) < Date.now() - maxAgeMs));
  const stale = names.filter((_, index) => old[index]);

  await Promise.all(stale.map((name) => rm(join(pluginRoot, name), { recursive: true, force: true })));

  return stale.length;
}

/** Removes the plugin folders and the Codex home folder of a run that has ended. */
export async function removeGsdExtensions(extensions: AgentExtensions | null): Promise<void> {
  const folders = [...(extensions?.plugins ?? []), ...(extensions?.cliHome ? [extensions.cliHome] : [])];

  await Promise.all(folders.map((folder) => rm(folder, { recursive: true, force: true })));
}

async function makePlugin(commands: string, pluginRoot: string): Promise<string> {
  const folder = await mkdtemp(join(pluginRoot, PLUGIN_PREFIX));
  const manifest = JSON.stringify({ name: PLUGIN_NAME, version: "1.0.0", description: "GSD's commands, given by the runner" });

  await chmod(folder, READABLE_FOLDER);
  await mkdir(join(folder, ".claude-plugin"), { recursive: true, mode: READABLE_FOLDER });
  await writeFile(join(folder, ".claude-plugin", "plugin.json"), manifest, { mode: READABLE_FILE });
  await copyMarkdown(commands, join(folder, "commands"));

  return folder;
}

// The plugin's commands as the SDK names them for its skills filter: `<plugin>:<command>`.
async function commandsOf(plugin: string): Promise<string[]> {
  const files = await readdir(join(plugin, "commands"));

  return files.filter((name) => name.endsWith(".md")).map((name) => `${PLUGIN_NAME}:${name.slice(0, -3)}`);
}

// Plain files only (a link is never followed), under names that are only a name.
async function copyMarkdown(from: string, to: string): Promise<void> {
  await mkdir(to, { recursive: true, mode: READABLE_FOLDER });

  const files = (await readdir(from, { withFileTypes: true }).catch(() => [])).filter((entry) => entry.isFile() && MARKDOWN.test(entry.name));

  await Promise.all(files.map(async (file) => writeFile(join(to, file.name), await readFile(join(from, file.name)), { mode: READABLE_FILE })));
}

async function subagentsIn(folder: string): Promise<Record<string, SubagentDefinition>> {
  const files = (await readdir(folder, { withFileTypes: true }).catch(() => [])).filter((entry) => entry.isFile() && MARKDOWN.test(entry.name));
  const parsed = await Promise.all(files.map(async (file) => ({ file: file.name, agent: parseSubagent(await readFile(join(folder, file.name), "utf8")) })));

  parsed.forEach(({ file, agent }) => agent.found || console.warn(`GSD agent ${file} is not given to the run: ${agent.reason}`));

  return Object.fromEntries(parsed.flatMap(({ agent }) => (agent.found ? [[agent.name, agent.definition] as const] : [])));
}

async function settingsOf(worktree: string): Promise<Record<string, unknown>> {
  const text = await readWorktreeText(worktree, SETTINGS_FILE);

  return text === null ? {} : (JSON.parse(text) as Record<string, unknown>);
}
