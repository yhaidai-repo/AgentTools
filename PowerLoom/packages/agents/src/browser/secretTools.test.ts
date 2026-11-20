import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { BrowserClient, HttpRequestInput } from "@powerloom/browser";
import type { DevHubClient } from "@powerloom/devhub";
import type { DataAccessLog } from "../DataAccessLog";
import type { AgentDeps } from "../models/AgentDeps";
import type { DataAccessEntry } from "../models/DataAccessEntry";
import { createSecretTools } from "./secretTools";

const context = { vault: "work-projects", agentId: "autotest", runId: 7, owner: "powerloom-run-7", taskId: "TT-1-001", pbiId: 1 };
const ORIGINS = ["https://localhost:5002"];
const API_KEY = "k3y-of-the-api";

function devHub(): Partial<DevHubClient> {
  return {
    secretNames: async () => ({ ok: true as const, value: { names: ["app-dev-user", "app-api-key"] } }),
    secretValue: async (name: string) => (name === "app-api-key" ? { ok: true as const, value: { value: API_KEY } } : { ok: false as const, message: `No dev-secrets value ${name}.`, denied: false }),
    redactionValues: async () => ({ ok: true as const, value: { values: ["pa55word"] } }),
  };
}

function harness(answer: { status: number; body: string }, devHubClient: Partial<DevHubClient> | null = devHub()) {
  const entries: DataAccessEntry[] = [];
  const sent: HttpRequestInput[] = [];
  const log = { record: async (entry: DataAccessEntry) => { entries.push(entry); } } as unknown as DataAccessLog;
  const deps = { outside: { log, requests: { request: async () => ({ id: "HT-1-001", created: true }) } } } as unknown as AgentDeps;
  const client = {
    httpRequest: async (input: HttpRequestInput) => {
      sent.push(input);

      return { ok: true as const, value: { status: answer.status, headers: { "content-type": "application/json" }, body: answer.body, bodyCut: false } };
    },
  } as unknown as BrowserClient;
  const access = devHubClient ? { client: devHubClient as DevHubClient, url: "http://devhub", buildUnpushedBranches: false } : null;
  const tools = createSecretTools(deps, context, { client, url: "http://browser:3400", allowedOrigins: ORIGINS }, access);

  return { tool: (name: string) => tools.find((tool) => tool.name === name)!, entries, sent };
}

describe("createSecretTools", () => {
  it("lists the value names DevHub offers, and says secrets need DevHub without it", async () => {
    const listed = await harness({ status: 200, body: "" }).tool("list_secret_names").handler({});
    const withoutDevHub = await harness({ status: 200, body: "" }, null).tool("list_secret_names").handler({});

    assert.equal(listed.text, "app-dev-user\napp-api-key");
    assert.match(withoutDevHub.text, /^Secrets need DevHub/);
  });

  it("logs listing the names as a DevHub call, not a browser one", async () => {
    const { tool, entries } = harness({ status: 200, body: "" });

    await tool("list_secret_names").handler({});

    assert.deepEqual([entries[0].kind, entries[0].resource, entries[0].target], ["localStack", "secret-names", "http://devhub"]);
  });

  it("fills a Basic placeholder from DevHub, sends it with the vault's origins and redaction values, and logs only the method and URL", async () => {
    const { tool, entries, sent } = harness({ status: 200, body: '{"id":1190908}' });

    const result = await tool("http_request").handler({ method: "GET", url: "https://localhost:5002/V1_0/Subscriptions/1190908", headers: { Authorization: "{{secret:app-api-key|basic}}" } });

    assert.equal(sent[0].headers?.Authorization, `Basic ${Buffer.from(`:${API_KEY}`).toString("base64")}`);
    assert.deepEqual(sent[0].allowedOrigins, ORIGINS);
    assert.deepEqual(sent[0].redact, [API_KEY, "pa55word"]);
    assert.match(result.text, /^HTTP 200\ncontent-type: application\/json\n\n\{"id":1190908\}$/);
    assert.equal(entries[0].request, "GET https://localhost:5002/V1_0/Subscriptions/1190908");
    assert.equal(entries[0].resource, "localhost:5002");
  });

  it("refuses a placeholder DevHub doesn't know, and one without DevHub, before sending", async () => {
    const unknown = harness({ status: 200, body: "" });
    const offline = harness({ status: 200, body: "" }, null);

    const missing = await unknown.tool("http_request").handler({ method: "GET", url: "https://localhost:5002/x", headers: { "X-Key": "{{secret:nope}}" } });
    const noDevHub = await offline.tool("http_request").handler({ method: "GET", url: "https://localhost:5002/x", headers: { "X-Key": "{{secret:app-api-key}}" } });

    assert.match(missing.text, /No dev-secrets value nope/);
    assert.match(noDevHub.text, /^Secrets need DevHub/);
    assert.equal(unknown.sent.length + offline.sent.length, 0);
  });

  it("sends a request without placeholders while DevHub is off, and marks a 5xx answer as an error", async () => {
    const { tool, sent } = harness({ status: 500, body: "boom" }, null);

    const result = await tool("http_request").handler({ method: "GET", url: "https://localhost:5002/x" });

    assert.equal(sent.length, 1);
    assert.equal(result.isError, true);
  });
});
