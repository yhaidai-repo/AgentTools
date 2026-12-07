import assert from "node:assert/strict";
import { once } from "node:events";
import type { Server } from "node:http";
import { describe, it, type TestContext } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ElicitRequestSchema, ToolListChangedNotificationSchema, type ClientCapabilities, type ElicitResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { AgentDefinition } from "@agenttools/config";
import type { UserAction } from "@powerloom/core";
import type { AzureUserLogin } from "@powerloom/azure";
import { ChatSessions } from "./ChatSessions";
import { McpHttpServer } from "./McpHttpServer";
import { chatHost } from "./testing/chatHost";
import { grantedChat } from "./testing/grantedChat";

const TOOL = "custom_echo";
const RUN: ElicitResult = { action: "accept", content: { decision: "Run" } };

function echo(runs: string[], changes: Partial<UserAction> = {}): UserAction {
  return {
    name: "echo", version: "1.0.0", buildKey: "build", description: "Echoes.", input: z.object({}), effect: "read",
    declares: { reads: ["pbi.list"], writes: [], hosts: ["api.example.com"], secrets: ["api-key"] },
    run: async (context) => (runs.push(context.actor), { ok: true, value: "echoed" }),
    ...changes,
  };
}

// A real MCP client over HTTP on a server whose chat agent is the given one and whose vault holds the given actions.
async function connected(agent: () => AgentDefinition, userActions: Record<string, unknown>, capabilities: ClientCapabilities = {}, more: { deps?: Record<string, unknown>; db?: Record<string, unknown> } = {}) {
  const sessions = new ChatSessions(chatHost(async () => agent(), { userActions, ...more.deps }, more.db));
  const http = new McpHttpServer({ token: "test", sessions, azureLogin: {} as AzureUserLogin, azureTokenSecret: "test-only", vaults: async () => ["test"], vaultsRoot: "" });
  const server = (http as unknown as { server: Server }).server;

  http.listen(0);
  await once(server, "listening");

  const address = server.address();

  assert.ok(address && typeof address !== "string");

  const client = new Client({ name: "synthetic", version: "1" }, { capabilities });
  const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${address.port}/mcp`), { requestInit: { headers: { authorization: "Bearer test" } } });
  const connect = () => client.connect(transport);
  const call = async () => {
    const result = await client.callTool({ name: TOOL, arguments: {} });

    return { text: (result.content as { text: string }[])[0]!.text, isError: result.isError };
  };
  const close = async () => {
    await client.close();
    await sessions.closeAll();
    server.closeAllConnections();
    await http.close();
  };

  return { client, connect, call, close };
}

// PowerLoom's run outputs endpoint under that host name, recording what is sent; every other request goes out as before
// (the MCP client's own).
function fakePowerLoomAt(test: TestContext, hostname: string) {
  const sent: { runId: number; outputs: any[] }[] = [];
  const send = globalThis.fetch;

  test.mock.method(globalThis, "fetch", async (input: Request | string | URL, init?: RequestInit) => {
    if (!(input instanceof Request) || new URL(input.url).hostname !== hostname) {
      return send(input, init);
    }

    sent.push({ runId: Number(new URL(input.url).pathname.split("/")[3]), ...(await input.json() as { outputs: any[] }) });

    return Response.json({ replayed: false, results: [{ ids: ["Q-001"], created: [true] }], lines: [] });
  });

  return sent;
}

function ready(actions: UserAction[]) {
  const answer = async () => ({ ok: true, value: { actions, errors: [] } });

  return { within: answer, of: answer, preload: () => {} };
}

describe("a chat's user action that needs a person's yes", { timeout: 20_000 }, () => {
  async function answering(answer: ElicitResult) {
    const runs: string[] = [];
    const asked: string[] = [];
    const action = echo(runs, { needsPersonYes: true });
    const agent = grantedChat(action);
    const chat = await connected(() => agent, ready([action]), { elicitation: {} });

    chat.client.setRequestHandler(ElicitRequestSchema, async (request) => (asked.push(request.params.message), answer));
    await chat.connect();

    return { ...chat, runs, asked };
  }

  it("asks the person, showing what the action declares, and runs on Run", async () => {
    const chat = await answering(RUN);
    try {
      const result = await chat.call();

      assert.deepEqual(result, { text: '"echoed"', isError: false });
      assert.deepEqual(chat.runs, ["chat:synthetic"]);
      assert.deepEqual(chat.asked, [['Run the action "echo"? Echoes.', "Effect: read", "Reads: pbi.list", "Writes: none", "Hosts: api.example.com", "Secrets: api-key"].join("\n")]);
    } finally { await chat.close(); }
  });

  for (const [choice, answer] of [["Cancel", { action: "accept", content: { decision: "Cancel" } }], ["a declined question", { action: "decline" }], ["a dismissed question", { action: "cancel" }]] as [string, ElicitResult][]) {
    it(`doesn't run on ${choice}`, async () => {
      const chat = await answering(answer);
      try {
        const result = await chat.call();

        assert.equal(result.isError, true);
        assert.match(result.text, /echo didn't run: you didn't choose Run\./);
        assert.deepEqual(chat.runs, []);
      } finally { await chat.close(); }
    });
  }

  it("asks in PowerLoom where the client can't ask: an open item of the vault that names the session", async (test) => {
    const sent = fakePowerLoomAt(test, "powerloom.test");
    const runs: string[] = [];
    const action = echo(runs, { needsPersonYes: true });
    const agent = grantedChat(action);
    const noEarlierQuestion = { selectDistinctOn: () => ({ from: () => ({ where: () => ({ orderBy: async () => [] }) }) }) };
    const chat = await connected(() => agent, ready([action]), {}, { deps: { powerloomUrl: "http://powerloom.test" }, db: noEarlierQuestion });
    try {
      await chat.connect();

      const result = await chat.call();

      assert.deepEqual(result, { text: "echo didn't run yet: it needs your yes, and this chat can't ask you. Answer Q-001 in PowerLoom (Approve or Reject), then call echo again with the same input.", isError: true });
      assert.deepEqual(runs, []);
      assert.equal(sent.length, 1);

      const item = sent[0]!.outputs[0].payload.items[0];

      assert.deepEqual([sent[0]!.runId, item.kind, item.vault, item.pbiId, item.parentId, item.status, item.assignee], [0, "question", "test", null, null, "open", "human"]);
      assert.deepEqual([item.data.actionApproval.action, item.data.actionApproval.vault, item.data.actionApproval.buildKey, item.data.actionApproval.requester], ["echo", "test", "build", "chat:synthetic"]);
      assert.match(item.data.actionApproval.chatSessionId, /^[0-9a-f-]{36}$/);
      assert.match(item.data.handoffContext, /Hosts: api\.example\.com/);
    } finally { await chat.close(); }
  });
});

describe("an open session's user action tool", { timeout: 20_000 }, () => {
  it("stops working at once when the grant is taken away or another version is granted", async () => {
    const runs: string[] = [];
    const action = echo(runs);
    const granted = grantedChat(action);
    let stored = granted;
    const chat = await connected(() => stored, ready([action]));
    try {
      await chat.connect();
      const first = await chat.call();

      stored = grantedChat({ ...action, effect: "destructive" });
      const changed = await chat.call();

      stored = { ...granted, capabilities: { ...granted.capabilities, integrations: {}, actionGrants: {} } };
      const revoked = await chat.call();

      assert.equal(first.isError, false);
      assert.deepEqual([changed.isError, revoked.isError], [true, true]);
      assert.match(revoked.text, /custom_echo isn't granted any more/);
      assert.equal(runs.length, 1);
    } finally { await chat.close(); }
  });
});

describe("a session that opened before a slow build ended", { timeout: 20_000 }, () => {
  it("gets the granted tool when the build is done, and tells the client its tool list changed", async () => {
    const action = echo([]);
    const agent = grantedChat(action);
    let finish!: () => void;
    const built = new Promise<void>((resolve) => { finish = resolve; });
    const userActions = {
      within: async () => ({ ok: true, value: { actions: [], errors: [], stillBuilding: true } }),
      of: async () => (await built, { ok: true, value: { actions: [action], errors: [] } }),
      preload: () => {},
    };
    const chat = await connected(() => agent, userActions);
    const changed = new Promise<void>((resolve) => chat.client.setNotificationHandler(ToolListChangedNotificationSchema, () => resolve()));
    const names = async () => (await chat.client.listTools()).tools.map((tool) => tool.name);
    try {
      await chat.connect();
      const before = await names();

      // The notification goes on the stream the client opens after initializing, so the build ends once that is open.
      await new Promise((resolve) => setTimeout(resolve, 200));
      finish();
      await changed;
      const after = await names();

      assert.equal(before.includes(TOOL), false);
      assert.equal(after.includes(TOOL), true);
      assert.equal((await chat.call()).isError, false);
    } finally { await chat.close(); }
  });
});
