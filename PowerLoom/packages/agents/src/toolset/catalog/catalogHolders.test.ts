import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import { holdersOf, type CatalogTool } from "@powerloom/core";
import { AGENT_DEFAULTS } from "../../agentDefaults";
import { CHAT_AGENT_ID } from "../../chat/models/ChatPrincipal";
import { catalogTools } from "./catalogTools";
import { chatOffersOf, runToolsetOf } from "./everyTool";

const LOADED_SKILLS = [{ name: "csv-export", description: "Export CSV", body: "# CSV export" }];

// A run is also given what only its situation adds (unread web pages, a kind of task) and the demonstration run narrows
// what its grants give, so the catalog holds more for an agent than one run is offered; never less.
describe("the catalog's holders cover what each agent is given", () => {
  let catalog: CatalogTool[];

  before(async () => {
    catalog = await catalogTools();
  });

  for (const agent of AGENT_DEFAULTS) {
    it(`for ${agent.id}`, async () => {
      const held = new Set(catalog.filter((tool) => holdersOf(tool, [agent]).length > 0).map((tool) => tool.name));
      const given = await offeredTo(agent);

      assert.deepEqual(given.filter((name) => !held.has(name)), []);
    });
  }

  it("holds for a quarantined agent (the Inspector) only write_result and what its grants give", () => {
    const inspector = AGENT_DEFAULTS.find((agent) => agent.id === "inspector")!;
    const held = catalog.filter((tool) => holdersOf(tool, [inspector]).length > 0).map((tool) => tool.name);

    assert.ok(held.includes("write_result"));
    assert.deepEqual(held.filter((name) => ["hand_off", "list_docs", "fact_propose", "fetch_document"].includes(name)), []);
  });

  it("holds the Mongo seed for the agents with both Mongo grants on, and the web document tools for those with web access", () => {
    const seed = catalog.find((tool) => tool.name === "mongo_seed")!;
    const fetch = catalog.find((tool) => tool.name === "fetch_document")!;
    const agent = (id: string, integrations: Record<string, boolean>, webAccess: boolean) => ({ ...AGENT_DEFAULTS[0], id, capabilities: { webAccess, integrations } }) as AgentDefinition;

    assert.deepEqual(holdersOf(seed, [agent("one", { localMongo: true }, false), agent("both", { localMongo: true, readMongo: true }, false)]), ["both"]);
    assert.deepEqual(holdersOf(fetch, [agent("web", {}, true), agent("none", {}, false), agent("quarantined", { onlyGranted: true }, true)]), ["web"]);
  });

  it("holds a tool for the agents whose Config grants it, and none for one no agent is granted", () => {
    const readFile = catalog.find((tool) => tool.name === "read_file")!;
    const resolveItem = catalog.find((tool) => tool.name === "resolve_item")!;
    const holders = holdersOf(readFile, AGENT_DEFAULTS);

    assert.deepEqual(holders.filter((id) => AGENT_DEFAULTS.find((agent) => agent.id === id)!.capabilities.integrations.readRepos !== true), []);
    assert.ok(holders.includes("planning"));
    assert.deepEqual(holdersOf(resolveItem, AGENT_DEFAULTS), []);
  });
});

async function offeredTo(agent: AgentDefinition): Promise<string[]> {
  const offered = agent.id === CHAT_AGENT_ID ? chatOffersOf(agent) : (await runToolsetOf(agent, agent.handles[0] ?? agent.id, {}, undefined, agent.skills.length > 0 ? LOADED_SKILLS : [])).offered;

  return offered.map((tool) => tool.name);
}
