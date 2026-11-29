import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentEvent } from "@agenttools/runtime";
import { REPLAY_RUN } from "../resume/replayDraft";
import { RunMeter } from "./RunMeter";

const at = new Date();

function call(runId: string): AgentEvent {
  return { type: "tool_call", callId: "c", name: "read_file", input: {}, runId, seq: 1, at };
}

function text(words: string): AgentEvent {
  return { type: "text", text: words, runId: "7", seq: 1, at };
}

function subAgentTurn(subAgentId: string, turns: number): AgentEvent {
  return { type: "sub_agent_turn", subAgentId, turns, maxTurns: 200, runId: "7", seq: 1, at };
}

describe("run meter", () => {
  it("counts the run's own tool calls, not a replay's", () => {
    const meter = new RunMeter();

    [call("7"), call("7"), call(REPLAY_RUN)].forEach((event) => meter.observe(event));

    assert.equal(meter.toolCalls, 2);
  });

  it("counts the main agent's calls alone: a sub-agent's calls don't use the run's turns", () => {
    const meter = new RunMeter();

    [call("7"), { ...call("7"), sessionId: "toolu_researcher" }, { ...call("7"), sessionId: "toolu_planner" }].forEach((event) => meter.observe(event));

    assert.equal(meter.toolCalls, 1);
  });

  it("adds up each sub-agent's latest turn count apart from the main agent's", () => {
    const meter = new RunMeter();

    [subAgentTurn("a", 1), subAgentTurn("b", 1), subAgentTurn("a", 2), subAgentTurn("a", 3)].forEach((event) => meter.observe(event));

    assert.equal(meter.subAgentTurns, 4);
    assert.equal(meter.toolCalls, 0);
  });

  it("keeps the agent's last three texts as its last words", () => {
    const meter = new RunMeter();

    ["one", "two", " three ", "four"].forEach((words) => meter.observe(text(words)));

    assert.equal(meter.lastWords, "two\n\nthree\n\nfour");
  });
});
