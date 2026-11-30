import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { WebSearchSettings, DataAccessEntry } from "@powerloom/core";
import type { AgentDeps } from "../models/AgentDeps";
import { NotInstalledSearchClient } from "./NotInstalledSearchClient";
import { SearchThrottle } from "./SearchThrottle";
import { createWebSearchTools } from "./webSearchTools";
import { WebSearchRequestError } from "./WebSearchRequestError";

const context = { vault: "work-projects", agentId: "better-research", runId: 42, owner: "powerloom-run-42", taskId: "AT-1-001", pbiId: 1 };
const SETTINGS: WebSearchSettings = { enabled: true, url: "http://searxng:8080", language: "auto", maxSearchesPerRun: 2, minSecondsBetweenSearches: 0, cacheHours: 24 };

function depsWithoutSearxng() {
  const entries: DataAccessEntry[] = [];
  const log = { record: async (entry: DataAccessEntry) => { entries.push(entry); } };
  const outside = { log, requests: { request: async () => ({ id: "HT-1-001", created: true }) } };
  const webSearch = { client: new NotInstalledSearchClient(), throttle: new SearchThrottle(), settings: SETTINGS };

  return { deps: { outside, webSearch } as unknown as AgentDeps, entries };
}

describe("search_web on a PowerLoom installed without SearXNG", () => {
  it("refuses every search with the way to add SearXNG", async () => {
    await assert.rejects(new NotInstalledSearchClient().search(), (error: unknown) => error instanceof WebSearchRequestError && /SearXNG isn't installed on this PowerLoom.*install\.ps1 -ChooseApps/.test(error.message));
  });

  it("says plainly that it isn't installed and points the agent to its own search, without crashing", async () => {
    const { deps, entries } = depsWithoutSearxng();
    const agent = { capabilities: { integrations: { powerloomWeb: true } } } as unknown as AgentDefinition;
    const tool = createWebSearchTools(deps, agent, context)[0];

    const result = await tool.handler({ query: "hets companion guide", count: 10 });

    assert.equal(result.isError, true);
    assert.match(result.text, /^Web search is unavailable \(SearXNG isn't installed on this PowerLoom; run pwsh scripts\/install\.ps1 -ChooseApps on the PC and add searxng\): use your own web search\.$/);
    assert.equal(entries[0].outcome, "failed");
  });

  it("answers the same way on the next search: a refusal is never cached", async () => {
    const { deps } = depsWithoutSearxng();
    const agent = { capabilities: { integrations: { powerloomWeb: true } } } as unknown as AgentDefinition;
    const tool = createWebSearchTools(deps, agent, context)[0];

    const first = await tool.handler({ query: "same words", count: 10 });
    const second = await tool.handler({ query: "same words", count: 10 });

    assert.equal(second.text, first.text);
    assert.equal(second.isError, true);
  });
});
