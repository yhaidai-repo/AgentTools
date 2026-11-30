import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { ToolDefinition } from "@agenttools/runtime";
import { z } from "zod";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { FORMER_TOOL_NAMES } from "../resume/formerToolNames";
import { everyTool } from "./catalog/everyTool";

// The run tools an action replaced (A8, user decision 2026-11-27: no aliases). Text an agent reads that still names one
// sends it to a tool it doesn't have. Each A8 piece adds the names it removes.
const REMOVED = ["close_record", "create_task", "list_notes", "list_open_records", "list_register", "list_skills", "read_code_rules", "read_note", "read_pbi", "read_ref", "report_bug", "report_failure", "search_vault", "use_skill"];
const REMOVED_NAME = new RegExp(`(?<![A-Za-z0-9_])(${REMOVED.join("|")})(?![A-Za-z0-9_])`);

const POWERLOOM_ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const PROMPTS_AND_SKILLS = ["packages/agents/prompts", "skills", "templates"];

async function filesUnder(folder: string): Promise<string[]> {
  const entries = await readdir(join(POWERLOOM_ROOT, folder), { recursive: true, withFileTypes: true });

  return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
}

async function namingFiles(folder: string): Promise<string[]> {
  const files = await filesUnder(folder);
  const texts = await Promise.all(files.map(async (file) => ({ file, text: await readFile(file, "utf8") })));

  assert.ok(files.length > 0, `${folder} holds no files`);

  return texts.filter(({ text }) => REMOVED_NAME.test(text)).map(({ file }) => file);
}

function textOf(tool: ToolDefinition<any>): string {
  return `${tool.name} ${tool.description} ${JSON.stringify(z.toJSONSchema(z.object(tool.input), { io: "input", unrepresentable: "any" }))}`;
}

describe("a removed run tool", () => {
  it("is named by no prompt, skill or vault template", async () => {
    const naming = await Promise.all(PROMPTS_AND_SKILLS.map(namingFiles));

    assert.deepEqual(naming.flat(), []);
  });

  it("is named by no tool's name, description or input", async () => {
    const naming = (await everyTool()).filter((tool) => REMOVED_NAME.test(textOf(tool))).map((tool) => tool.name);

    assert.deepEqual(naming, []);
  });

  it("replays only as a tool that still exists", async () => {
    const names = new Set((await everyTool()).map((tool) => tool.name));
    const unknown = [...FORMER_TOOL_NAMES].filter(([former, current]) => !REMOVED.includes(former) || !names.has(current));

    assert.deepEqual(unknown, []);
  });

  it("is named by no grant's description", () => {
    const specs = AGENT_DEFAULTS.flatMap((agent) => agent.integrationSpecs ?? []);
    const naming = specs.filter((spec) => REMOVED_NAME.test(JSON.stringify(spec))).map((spec) => spec.key);

    assert.deepEqual([...new Set(naming)], []);
  });
});
