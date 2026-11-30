import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { defineTool, type ToolDefinition } from "@agenttools/runtime";
import { ACTIONS, actionToolName, readRefAction, type ActionContext } from "@powerloom/core";
import { actionOfTool, createActionTool } from "../actionTool";
import { createSessionTools } from "../agentSessions/sessionTools";
import { createResolveItemTool } from "../coordinator/resolveItemTool";
import { agentOf } from "../userActions/testing/grantedUserAction";
import { fixRunTools, planningRunTools, runToolsOf, webDocumentTools } from "./catalog/everyTool";
import { anything } from "./catalog/standIns";

// A8 (user decision 2026-11-27): one job is one Action with one name, never a run tool beside it.

// Run tools that double an action, or the chat's variant, in words of their own: a name made of an action's words is
// found without being listed here. A pair stays after its tool is removed, so a tool that comes back fails the guard.
const KNOWN_DUPLICATES: Record<string, string> = {
  close_record: "register_close",
  list_notes: "vault_notes",
  list_open_records: "vault_registers",
  list_register: "vault_registers",
  list_skills: "skill_list",
  read_attachment: "the chat's read_attachment",
  read_note: "read_doc",
  read_test_cases: "the chat's read_test_cases",
  search_vault: "search_docs",
  use_skill: "skill_get",
};

// The ones the runs still have: none since A8.4, and a name is never added.
const STILL_TO_REMOVE: string[] = [];

const DUPLICATE_KEYS = new Set([...ACTIONS.map((action) => actionToolName(action.name)), ...Object.keys(KNOWN_DUPLICATES)].map(jobKey));

// Every tool a run can be given: the toolset's (also with a skill to load), the web document tools, and those a run
// gets only with agents it may start or as the Coordinator of an Auto flow.
async function everyRunTool(): Promise<ToolDefinition<any>[]> {
  const skills = await runToolsWithSkill();
  const sessions = createSessionTools(anything(), [{ id: "planning", label: "Planning", description: "Plans." }]);

  return [...(await planningRunTools()), ...(await fixRunTools()), ...webDocumentTools(), ...skills, ...sessions, createResolveItemTool(anything())];
}

async function runToolsWithSkill(): Promise<ToolDefinition<any>[]> {
  const loaded = [{ name: "csv-export", description: "Export CSV", body: "# CSV export" }];

  return runToolsOf(agentOf("planning"), "planning", loaded);
}

/** The names of the tools that double an action: made of an action's words, or of a known pair's, without being it. */
function duplicatesIn(tools: ToolDefinition<any>[]): string[] {
  const names = tools.filter(isDuplicate).map((tool) => tool.name);

  return [...new Set(names)].sort();
}

function isDuplicate(tool: ToolDefinition<any>): boolean {
  return !isActionsOwnTool(tool) && DUPLICATE_KEYS.has(jobKey(tool.name));
}

// The adapter's tool of a registered action, under that action's name.
function isActionsOwnTool(tool: ToolDefinition<any>): boolean {
  const action = actionOfTool(tool);

  return action !== undefined && ACTIONS.includes(action) && actionToolName(action.name) === tool.name;
}

// A name's words in one order, so `mcp__agent__closeItem`, `item-close` and `Item_Close` all match `item_close`.
function jobKey(name: string): string {
  const spaced = name.replace(/^mcp__.+?__/, "").replace(/([a-z0-9])([A-Z])/g, "$1 $2");
  const words = spaced.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

  return words.sort().join(" ");
}

async function committedCount(): Promise<number> {
  const file = await readFile(new URL("./duplicateToolsLeft.json", import.meta.url), "utf8");

  return (JSON.parse(file) as { left: number }).left;
}

function named(name: string): ToolDefinition<any> {
  return defineTool({ name, description: name, input: {}, handler: async () => ({ text: "" }) });
}

describe("no run tool doubles an action", () => {
  it("but the ones still to remove", async () => {
    assert.deepEqual(duplicatesIn(await everyRunTool()), STILL_TO_REMOVE);
  });

  it("and no more of those are listed than the committed count, which only goes down", async () => {
    const left = await committedCount();

    assert.equal(STILL_TO_REMOVE.length, left, `${STILL_TO_REMOVE.length} run tools are listed as still to remove and duplicateToolsLeft.json says ${left}: lower it with the list; raising it needs a reviewer's yes`);
  });
});

describe("the duplicate guard", () => {
  it("finds an action's name however it is written", () => {
    const spellings = ["item-close", "itemClose", "Item_Close", "close_item", "mcp__agent__item_close"];

    assert.deepEqual(duplicatesIn(spellings.map(named)), [...spellings].sort());
  });

  it("finds a known pair's run tool, also written another way, and lets another tool through", () => {
    assert.deepEqual(duplicatesIn([named("listSkills"), named("use_skill"), named("list_files")]), ["listSkills", "use_skill"]);
  });

  it("finds the vault review's former tools for the jobs the shared vault tools do, also written another way", () => {
    const former = ["close_record", "list_notes", "list_open_records", "read_note", "readNote", "search_vault"];

    assert.deepEqual(duplicatesIn(former.map(named)), [...former].sort());
  });

  it("lets an action's own tool through, also copied by a wrapper or with an input fixed", () => {
    const own = createActionTool("ref_read", readRefAction, {} as ActionContext);
    const fixed = createActionTool("ref_read", readRefAction, {} as ActionContext, { ref: "PBI-1" });
    const wrapped = { ...own, handler: async () => ({ text: "wrapped" }) };

    assert.deepEqual(duplicatesIn([own, fixed, wrapped]), []);
  });

  it("finds an action's tool under another name, and a tool written to look like an action's", () => {
    const own = createActionTool("ref_read", readRefAction, {} as ActionContext);
    const renamed = createActionTool("read_ref", readRefAction, {} as ActionContext);
    const lookalike = defineTool({ name: "ref_read", description: own.description, input: own.input, handler: own.handler });

    assert.deepEqual(duplicatesIn([renamed, lookalike]), ["read_ref", "ref_read"]);
  });
});
