import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CodexToolServer, RunAbort, buildSdkOptions, defineTool, type AgentRequest, type ToolDefinition } from "@agenttools/runtime";
import { agentRun, type PowerLoomDb } from "@powerloom/db";
import { ReadLog } from "../evidence/ReadLog";
import { createReadRefTool } from "../pbiContext/readRefTool";
import type { ResultDraft } from "./models/ResultDraft";
import { createResultTool } from "./resultTool";
import { RunResult } from "./RunResult";

type Connectable = { instance: { connect(transport: InMemoryTransport): Promise<void> } };

const SOURCE = "vault://synthetic/source/read_doc";
const VAULT_ROOT = join(tmpdir(), "result-read-back", "backlog", "work");

// A stored result naming tools literally: its locator, claim, support and custody hold `read_doc`, `ref_read` and `write_result`.
async function writtenResult(): Promise<ResultDraft> {
  const log = new ReadLog("Task AT-1: check the note");
  const source = log.add(`The note at ${SOURCE}`);
  const result = new RunResult();

  await createResultTool(result, log).handler({
    status: "complete",
    body: "read_doc returned the note",
    data: { claim: "read_doc returned the note", support: "ref_read RUN-8 shows read_doc, then write_result", custody: "read_doc@2026-12-02" },
    evidence: [{ source, ref: SOURCE, note: "read_doc returned the note" }],
  });

  assert.ok(result.latest);

  return result.latest;
}

// RUN-8 as the backlog stores what write_result recorded; the run has no result note on disk. The ref ownership check (the
// query that ends in limit(1)) finds RUN-8 in the run's vault.
function storedRunDb(draft: ResultDraft): PowerLoomDb {
  const row = { runId: 8, agent: "validator", taskId: "AT-1", pbiId: null, outcome: "success", error: null, startedAt: "2026-12-02T12:00:00.000Z", endedAt: "2026-12-02T12:01:00.000Z", resultStatus: draft.status, resultBody: draft.body, resultData: draft.data, resultEvidence: draft.evidence, resultCreatedAt: "2026-12-02T12:01:00.000Z" };
  const rowsOf = (table: unknown) => (table === agentRun ? [row] : []);
  const answer = (rows: object[]) => ({ then: (resolve: (value: object[]) => unknown) => resolve(rows), limit: async () => [{ id: 8 }] });
  const chain = (rows: object[]): object => ({ leftJoin: () => chain(rows), where: () => answer(rows) });

  return { select: () => ({ from: (table: unknown) => chain(rowsOf(table)) }) } as unknown as PowerLoomDb;
}

function runTools(db: PowerLoomDb): ToolDefinition<any>[] {
  const readDoc = defineTool({ name: "read_doc", description: "Reads a vault note", input: {}, handler: async () => ({ text: "" }) });

  return [createReadRefTool(db, VAULT_ROOT), createResultTool(new RunResult(), new ReadLog("x")), readDoc];
}

function textOf(result: Awaited<ReturnType<Client["callTool"]>>): string {
  return (result.content as { type: string; text?: string }[]).map((item) => item.text ?? "").join("");
}

async function readThroughCodex(tools: ToolDefinition<any>[]): Promise<string> {
  const server = await CodexToolServer.start(tools, new AbortController().signal);
  const client = new Client({ name: "test", version: "1" });

  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(server.url), { requestInit: { headers: { Authorization: "Bearer " + server.token } } }));

    return textOf(await client.callTool({ name: "ref_read", arguments: { ref: "RUN-8" } }));
  } finally {
    await client.close();
    await server.close();
  }
}

async function readThroughClaude(tools: ToolDefinition<any>[]): Promise<string> {
  const request: AgentRequest = { runId: "run-1", model: { provider: "anthropic", model: "claude-opus-5-5", effort: "high" }, systemPrompt: "system", firstMessage: "hello", tools, limits: { maxTurns: 10, timeoutMs: 2000 } };
  const abort = new RunAbort(2000);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1" });

  try {
    const options = await buildSdkOptions(request, abort, { projectDir: "D:/host", conversation: undefined, apiProxied: false });

    await (options.mcpServers?.agent as unknown as Connectable).instance.connect(serverTransport);
    await client.connect(clientTransport);

    return textOf(await client.callTool({ name: "ref_read", arguments: { ref: "RUN-8" } }));
  } finally {
    await client.close();
    abort.dispose();
  }
}

// Problem report PR-01a236c5: a Validator reading a stored result through the Codex bridge got `read_doc` as its alias.
describe("a result read back through an agent's tool server", () => {
  it("reaches the model as ref_read reads it natively, through the Codex and the Claude adapter", async () => {
    const db = storedRunDb(await writtenResult());
    const tools = runTools(db);
    const native = (await createReadRefTool(db, VAULT_ROOT).handler({ ref: "RUN-8" })).text;

    assert.match(native, /vault:\/\/synthetic\/source\/read_doc/);
    assert.equal(await readThroughCodex(tools), native);
    assert.equal(await readThroughClaude(tools), native);
  });
});
