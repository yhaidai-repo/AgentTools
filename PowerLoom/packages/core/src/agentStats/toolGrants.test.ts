import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { CatalogTool } from "../models/CatalogTool";
import { AUTO_FLOW_GRANT, CAN_ASSIGN_GRANT, CAN_START_AGENTS_GRANT, holdersOf, NOT_ONLY_GRANTED_GRANT, SKILLS_GRANT, WEB_ACCESS_GRANT } from "./toolGrants";

function agent(id: string, integrations: Record<string, boolean> = {}, settings: Partial<AgentDefinition> = {}): AgentDefinition {
  return { id, canAssign: [], skills: [], capabilities: { webAccess: false, integrations }, ...settings } as unknown as AgentDefinition;
}

function tool(grants: string[] | null, chatGrants: string[] | null = null): CatalogTool {
  return { name: "a_tool", summary: "", source: "", grants, chatGrants };
}

const AGENTS = [
  agent("planning", { readSql: true, readMongo: true }, { canAssign: ["research"], skills: ["csv"] }),
  agent("research", { localMongo: true }, { canStartAgents: ["planning"] }),
  agent("chat", { readSql: true, readMongo: true, localMongo: true }),
];

describe("holdersOf", () => {
  it("is every agent for a tool with no grant to need, and none for a tool no run has", () => {
    assert.deepEqual(holdersOf(tool([]), AGENTS), ["planning", "research"]);
    assert.deepEqual(holdersOf(tool(null), AGENTS), []);
  });

  it("is the agents with any of the integration switches on", () => {
    assert.deepEqual(holdersOf(tool(["readSql", "localMongo"]), AGENTS), ["planning", "research"]);
    assert.deepEqual(holdersOf(tool(["readSql"]), AGENTS), ["planning"]);
  });

  it("is the agents whose settings give it: tasks they may create, agents they may start, skills to load", () => {
    assert.deepEqual(holdersOf(tool([CAN_ASSIGN_GRANT]), AGENTS), ["planning"]);
    assert.deepEqual(holdersOf(tool([CAN_START_AGENTS_GRANT]), AGENTS), ["research"]);
    assert.deepEqual(holdersOf(tool([SKILLS_GRANT]), AGENTS), ["planning"]);
  });

  it("is the agents with web access, and every agent but a quarantined one for what every agent has", () => {
    const web = [agent("web", {}, { capabilities: { webAccess: true, integrations: {} } }), agent("quarantined", { onlyGranted: true }, { capabilities: { webAccess: true, integrations: { onlyGranted: true } } }), agent("none")];

    assert.deepEqual(holdersOf(tool([WEB_ACCESS_GRANT]), web), ["web", "quarantined"]);
    assert.deepEqual(holdersOf(tool([NOT_ONLY_GRANTED_GRANT]), web), ["web", "none"]);
    assert.deepEqual(holdersOf(tool([`${WEB_ACCESS_GRANT}+${NOT_ONLY_GRANTED_GRANT}`]), web), ["web"]);
    assert.deepEqual(holdersOf(tool([]), web), ["web", "quarantined", "none"]);
  });

  it("is no agent for the tool a flow gives its entry", () => {
    assert.deepEqual(holdersOf(tool([AUTO_FLOW_GRANT], [AUTO_FLOW_GRANT]), AGENTS), []);
  });

  it("is the agents with every switch of a joint grant on", () => {
    assert.deepEqual(holdersOf(tool(["readMongo+localMongo"]), AGENTS), []);
    assert.deepEqual(holdersOf(tool(null, ["readMongo+localMongo"]), AGENTS), ["chat"]);
  });

  it("gives the chat agent what chats are given, apart from what runs get", () => {
    assert.deepEqual(holdersOf(tool(["readSql"], []), AGENTS), ["planning", "chat"]);
    assert.deepEqual(holdersOf(tool([], null), AGENTS), ["planning", "research"]);
  });
});
