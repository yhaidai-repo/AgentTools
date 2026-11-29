import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import type { AgentEvent } from "../../models/AgentEvent";
import type { AgentRequest } from "../../models/AgentRequest";
import { DEFAULT_SUB_AGENT_MAX_TURNS } from "../../models/RunLimits";
import { FakeClaudeSdk } from "../../testSupport/FakeClaudeSdk";
import { ClaudeAgentSdkRuntime } from "./ClaudeAgentSdkRuntime";
import { SubAgentCap } from "./SubAgentCap";
import { ToolReports } from "./ToolReports";
import { TOOL_SERVER_NAME } from "./toSdkTools";

const CAP = 3;
const MAIN_LIMIT = 4;

/** A sub-agent and the number of its reply that makes the call; null for the main session. */
type Asked = [name: string, reply: number] | null;

function request(limits: Partial<AgentRequest["limits"]> = {}): AgentRequest {
  return { runId: "run-1", model: { provider: "anthropic", model: "claude-opus-5-5" }, systemPrompt: "system", firstMessage: "hello", tools: [], capabilities: { subAgents: true }, limits: { maxTurns: MAIN_LIMIT, subAgentMaxTurns: CAP, timeoutMs: 5000, ...limits } };
}

function started(name: string): SDKMessage {
  return { type: "system", subtype: "task_started", task_id: `task-${name}`, tool_use_id: `toolu_${name}`, subagent_type: "general-purpose", description: name } as unknown as SDKMessage;
}

// The tool call a sub-agent's reply makes.
function callOf(name: string, id: number): string {
  return `toolu_${name}_${id}`;
}

// One frame of a sub-agent's reply; the frames of one reply share its message id.
function reply(name: string, id: number): SDKMessage {
  const call = { type: "tool_use", id: callOf(name, id), name: "mcp__agent__note", input: {} };

  return { type: "assistant", parent_tool_use_id: `toolu_${name}`, message: { id: `${name}-${id}`, model: "claude-opus-5-5", content: [call] } } as unknown as SDKMessage;
}

function replies(name: string, count: number): SDKMessage[] {
  return Array.from({ length: count }, (_, index) => reply(name, index + 1));
}

function done(): SDKMessage {
  return { type: "result", subtype: "success", is_error: false, result: "done", num_turns: 2, duration_ms: 5, total_cost_usd: 1, modelUsage: {}, session_id: "s" } as unknown as SDKMessage;
}

// What the run's PreToolUse hook answers the call of a sub-agent's reply; the main session's call names no agent.
async function decisionOf(options: Options, asked: Asked): Promise<string | undefined> {
  const hook = options.hooks!.PreToolUse![0].hooks[0];
  const callId = asked ? callOf(...asked) : "toolu_main";
  const agent = asked ? { agent_id: `task-${asked[0]}`, agent_type: "general-purpose" } : {};
  const input = { hook_event_name: "PreToolUse", tool_name: "mcp__agent__note", tool_input: {}, tool_use_id: callId, ...agent };
  const output = await hook(input as never, callId, { signal: new AbortController().signal }) as { hookSpecificOutput?: { permissionDecision?: string } };

  return output.hookSpecificOutput?.permissionDecision;
}

async function runOf(messages: SDKMessage[], askedAfter: Asked[] = [], limits: Partial<AgentRequest["limits"]> = {}) {
  const decisions: (string | undefined)[] = [];
  const events: AgentEvent[] = [];
  const sdk: FakeClaudeSdk = new FakeClaudeSdk(TOOL_SERVER_NAME, [{
    messages,
    beforeEnd: async () => {
      for (const asked of askedAfter) {
        decisions.push(await decisionOf(sdk.queries[0].options, asked));
      }
    },
  }]);

  for await (const event of new ClaudeAgentSdkRuntime(false, { sdk }).run(request(limits))) {
    events.push(event);
  }

  return { sdk, events, decisions };
}

describe("ClaudeAgentSdkRuntime sub-agent turn cap", () => {
  it("leaves the main turn limit to the SDK and a sub-agent's replies out of it", async () => {
    const { sdk, events } = await runOf([started("a"), ...replies("a", MAIN_LIMIT * 3), done()]);
    const result = events.at(-1) as { reason: string; turns: number };

    assert.equal(sdk.queries[0].options.maxTurns, MAIN_LIMIT);
    assert.deepEqual([result.reason, result.turns], ["success", 2]);
  });

  it("counts each reply of a sub-agent once, however many frames it sends", async () => {
    const { events } = await runOf([started("a"), reply("a", 1), reply("a", 1), reply("a", 2), done()]);
    const turns = events.filter((event) => event.type === "sub_agent_turn").map((event) => [event.subAgentId, event.turns, event.maxTurns]);

    assert.deepEqual(turns, [["toolu_a", 1, CAP], ["toolu_a", 2, CAP]]);
  });

  it("refuses the calls of the sub-agent over its cap only: not one at its cap, not the main session", async () => {
    const messages = [started("over"), started("at"), ...replies("over", CAP + 1), ...replies("at", CAP), done()];
    const { decisions } = await runOf(messages, [["over", CAP + 1], ["over", CAP], ["at", CAP], null]);

    assert.deepEqual(decisions, ["deny", undefined, undefined, undefined]);
  });

  it("takes a call asked about before its reply arrived as the sub-agent's next turn", async () => {
    const messages = [started("full"), started("room"), ...replies("full", CAP), ...replies("room", CAP - 1), done()];
    const { decisions } = await runOf(messages, [["full", CAP + 1], ["room", CAP]]);

    assert.deepEqual(decisions, ["deny", undefined]);
  });

  it("keeps refusing a sub-agent that calls on past its cap, and the run goes on", async () => {
    const { decisions, events } = await runOf([started("a"), ...replies("a", CAP + 20), done()], [["a", CAP + 1], ["a", CAP + 20]]);

    assert.deepEqual(decisions, ["deny", "deny"]);
    assert.equal((events.at(-1) as { reason: string }).reason, "success");
  });

  it("tells a tool that a sub-agent made the call, once the policy was asked about it", async () => {
    const cap = new SubAgentCap(CAP);
    const reports = new ToolReports((callId) => cap.isSubAgentCall(callId));
    const contextOf = (callId: string) => reports.contextFor("note", { _meta: { "claudecode/toolUseId": callId } });

    await cap.policy({ callId: "toolu_sub", name: "note", input: {}, taskId: "task-a", agentType: "general-purpose" });
    await cap.policy({ callId: "toolu_main", name: "note", input: {}, taskId: null, agentType: null });

    assert.deepEqual([contextOf("toolu_sub").isSubAgent, contextOf("toolu_main").isSubAgent], [true, undefined]);
  });

  it("caps a sub-agent at the default when the request sets no cap", async () => {
    const asked: Asked[] = [["a", DEFAULT_SUB_AGENT_MAX_TURNS], ["a", DEFAULT_SUB_AGENT_MAX_TURNS + 1]];
    const { decisions } = await runOf([started("a"), ...replies("a", DEFAULT_SUB_AGENT_MAX_TURNS + 1), done()], asked, { subAgentMaxTurns: undefined });

    assert.deepEqual(decisions, [undefined, "deny"]);
  });

  it("still stops the whole run at its time limit while a sub-agent is within its cap", async () => {
    const sdk = new FakeClaudeSdk(TOOL_SERVER_NAME, [{ messages: [started("a"), reply("a", 1)], beforeEnd: () => new Promise((resolve) => setTimeout(resolve, 60)) }]);
    const events: AgentEvent[] = [];

    for await (const event of new ClaudeAgentSdkRuntime(false, { sdk }).run(request({ timeoutMs: 20 }))) {
      events.push(event);
    }

    assert.equal((events.at(-1) as { reason: string }).reason, "timeout");
  });
});
