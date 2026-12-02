import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { ToolDefinition } from "@agenttools/runtime";
import { toolCatalog } from "@powerloom/core";
import { z } from "zod";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { catalogTools } from "./catalog/catalogTools";
import { everyTool } from "./catalog/everyTool";

// Text an agent or a chat reads names a tool as `name_with_underscores`. A name no tool has sends the reader to a tool that
// isn't there, so every such name in a prompt, a skill or the vault templates is a tool, an input field of one, or a word
// of the outside (a coding CLI's tool, a GSD key, a verdict, a note's frontmatter key) listed here.
const NOT_POWERLOOM_TOOLS = [
  "agent_skills",
  "applies_to",
  "files_modified",
  "followup_task",
  "gaps_found",
  "human_needed",
  "last_verified",
  "missing_test_data",
  "must_haves",
  "not_run",
  "quick_id",
  "reasoning_effort",
  "send_message",
  "source_branch",
  "spawn_agent",
  "start_session",
  "task_dir",
  "task_name",
  "verified_against",
  "wait_agent",
];

const POWERLOOM_ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const TEXT_FOLDERS = ["packages/agents/prompts", "skills", "templates"];
const TOOL_NAME = /`([a-z][a-zA-Z]*(?:_[a-zA-Z]+)+)`/g;
const NEEDS_BLOCK = /\{\{#needs[^}]*\}\}[\s\S]*?\{\{\/needs\}\}/g;

async function markdownFilesUnder(folder: string): Promise<string[]> {
  const entries = await readdir(join(POWERLOOM_ROOT, folder), { recursive: true, withFileTypes: true });

  return entries.filter((entry) => entry.isFile() && entry.name.endsWith(".md")).map((entry) => join(entry.parentPath, entry.name));
}

function namesIn(text: string): string[] {
  return [...new Set([...text.matchAll(TOOL_NAME)].map((match) => match[1]))];
}

function fieldsOf(schema: unknown): string[] {
  if (typeof schema !== "object" || schema === null) {
    return [];
  }

  const properties = (schema as { properties?: Record<string, unknown> }).properties ?? {};
  const own = Object.keys(properties);
  const nested = Object.values(schema).flatMap((value) => (Array.isArray(value) ? value.flatMap(fieldsOf) : fieldsOf(value)));

  return [...own, ...nested];
}

function inputFieldsOf(tool: ToolDefinition<any>): string[] {
  return fieldsOf(z.toJSONSchema(z.object(tool.input), { io: "input", unrepresentable: "any" }));
}

async function knownNames(): Promise<Set<string>> {
  const defined = await everyTool();
  const cataloged = await catalogTools();
  const parameters = cataloged.flatMap((tool) => (tool.parameters ?? []).map((parameter) => parameter.name));

  return new Set([...NOT_POWERLOOM_TOOLS, ...defined.map((tool) => tool.name), ...defined.flatMap(inputFieldsOf), ...cataloged.map((tool) => tool.name), ...parameters]);
}

describe("the tools the instructions name", () => {
  it("exist: every name in a prompt, skill or vault template is a tool, an input field or a listed outside word", async () => {
    const known = await knownNames();
    const files = (await Promise.all(TEXT_FOLDERS.map(markdownFilesUnder))).flat();
    const unknown: string[] = [];

    for (const file of files) {
      const text = await readFile(file, "utf8");

      unknown.push(...namesIn(text).filter((name) => !known.has(name)).map((name) => `${file.slice(POWERLOOM_ROOT.length)}: ${name}`));
    }

    assert.deepEqual(unknown, []);
  });

  it("are held by the agent whose prompt names them, unless the prompt asks for them with {{#needs}}", async () => {
    const rows = toolCatalog([], [], [], AGENT_DEFAULTS);
    const holders = new Map(rows.map((row) => [row.name, row.holders]));
    const notHeld: string[] = [];

    for (const agent of AGENT_DEFAULTS) {
      const text = await readFile(join(POWERLOOM_ROOT, "packages/agents/prompts", `${agent.id}.md`), "utf8").catch(() => "");
      const named = namesIn(text.replace(NEEDS_BLOCK, "")).filter((name) => holders.has(name));

      notHeld.push(...named.filter((name) => !holders.get(name)!.includes(agent.id)).map((name) => `${agent.id}: ${name}`));
    }

    assert.deepEqual(notHeld, []);
  });
});
