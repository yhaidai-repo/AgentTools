import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { ConfluenceClient } from "@powerloom/confluence";
import { AGENT_DEFAULTS } from "./agentDefaults";
import { CONFLUENCE_INTEGRATION, createConfluenceTools } from "./confluenceTools";
import type { AgentDeps } from "./models/AgentDeps";
import type { ConfluenceAccess } from "./models/ConfluenceAccess";
import type { OutsideAccessContext } from "./models/OutsideAccessContext";

const OFF = "Confluence is off for work: switch it on in Configuration → Integrations.";
const CONTEXT: OutsideAccessContext = { vault: "work", agentId: "chat", runId: null, owner: "powerloom-chat-s1", taskId: null, pbiId: null };

function depsOf(confluence: ConfluenceAccess, rows: { outcome: string; reason: string | null }[] = []): AgentDeps {
  const log = { record: async (row: { outcome: string; reason: string | null }) => { rows.push(row); } };

  return { confluence, outside: { log, requests: { request: async () => ({ id: "HT-1-001", created: true }) } } } as unknown as AgentDeps;
}

function agentWithConfluence(on: boolean): AgentDefinition {
  const base = AGENT_DEFAULTS.find((agent) => agent.id === "chat")!;

  return { ...base, capabilities: { ...base.capabilities, integrations: { ...base.capabilities.integrations, [CONFLUENCE_INTEGRATION]: on } } };
}

describe("the Confluence tools", () => {
  it("are not offered to an agent that has the integration off", () => {
    assert.deepEqual(createConfluenceTools(depsOf({ client: null, site: null, problem: OFF }), agentWithConfluence(false), CONTEXT), []);
  });

  it("stay while the vault's Confluence is off or incomplete, and every call says so, logged as refused", async () => {
    const rows: { outcome: string; reason: string | null }[] = [];
    const tools = createConfluenceTools(depsOf({ client: null, site: null, problem: OFF }, rows), agentWithConfluence(true), CONTEXT);
    const [read, search] = [tools.find((tool) => tool.name === "read_confluence_page")!, tools.find((tool) => tool.name === "search_confluence")!];

    const page = await read.handler({ url: "https://x.atlassian.net/wiki/spaces/A/pages/1/T" }, {} as never);
    const hits = await search.handler({ text: "rules" }, {} as never);

    assert.deepEqual([page.text, page.isError, hits.text, hits.isError], [OFF, true, OFF, true]);
    assert.deepEqual(rows.map((row) => [row.outcome, row.reason]), [["refused", OFF], ["refused", OFF]]);
  });

  it("read and search with the vault's account when its Confluence is on", async () => {
    const client = {
      page: async (url: string) => ({ id: "1", title: "Rules", version: 2, html: `<p>from ${url}</p>` }),
      search: async (site: string) => [{ title: "Rules", url: `${site}/wiki/spaces/A/pages/1`, excerpt: "" }],
    } as unknown as ConfluenceClient;
    const tools = createConfluenceTools(depsOf({ client, site: "https://x.atlassian.net", problem: null }), agentWithConfluence(true), CONTEXT);

    const page = await tools.find((tool) => tool.name === "read_confluence_page")!.handler({ url: "https://x.atlassian.net/wiki/spaces/A/pages/1/Rules" }, {} as never);
    const hits = await tools.find((tool) => tool.name === "search_confluence")!.handler({ text: "rules" }, {} as never);

    assert.match(page.text, /^# Rules \(version 2\)/);
    assert.equal(hits.text, "- Rules: https://x.atlassian.net/wiki/spaces/A/pages/1");
  });
});
