import assert from "node:assert/strict";
import { test } from "node:test";
import { answerOf, McpSession, resultMessage } from "./McpSession";

test("an SSE answer's result is its last data line with a result", () => {
  const body = 'event: message\ndata: {"jsonrpc":"2.0","method":"notifications/progress"}\n\ndata: {"jsonrpc":"2.0","id":1,"result":{"content":[{"type":"text","text":"typed"},{"type":"image","data":"x"}]}}\n';

  assert.deepEqual(answerOf(resultMessage(body, "text/event-stream")), { text: "typed", isError: false });
});

test("a JSON-RPC error and a missing result are failures", () => {
  assert.deepEqual(answerOf(resultMessage('{"error":{"message":"no such ref"}}', "application/json")), { text: "no such ref", isError: true });
  assert.deepEqual(answerOf(resultMessage("not json", "application/json")), { text: "The MCP gave no result.", isError: true });
});

test("without the agent's session there is nothing to call", async () => {
  const answer = await new McpSession(1).callTool("browser_close", {});

  assert.equal(answer.isError, true);
});
