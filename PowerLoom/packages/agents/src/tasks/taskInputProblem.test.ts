import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { guideRequestBlock, guideRequestSchema } from "@powerloom/core";
import type { localItem } from "@powerloom/db";
import { AGENT_DEFAULTS } from "../agentDefaults";
import type { TaskContext } from "../models/TaskContext";
import { taskInputProblem } from "./taskInputProblem";

type ItemRow = typeof localItem.$inferSelect;

const request = guideRequestSchema.parse({ mode: "remote-url", url: "https://app.example.test", allowedOrigins: ["https://app.example.test"], audience: "Support", environment: "test", permittedActions: "view", data: "synthetic", owner: "Support" });

function contextOf(agentId: string): TaskContext {
  return { agent: AGENT_DEFAULTS.find((agent) => agent.id === agentId)!, deps: {} } as unknown as TaskContext;
}

function taskWith(body: string): ItemRow {
  return { id: "XT-1", kind: "demonstration", body } as ItemRow;
}

describe("taskInputProblem", () => {
  it("names the missing input block of a demonstration task before any run starts", async () => {
    const problem = await taskInputProblem(contextOf("demonstration"), taskWith("Show the admin flow."));

    assert.match(problem ?? "", /^The demonstration can't start: Add a demonstration input block/);
  });

  it("names invalid demonstration input", async () => {
    const problem = await taskInputProblem(contextOf("demonstration"), taskWith("Show it.\n\n```demonstration\n{\"mode\":\"remote-url\"}\n```"));

    assert.match(problem ?? "", /Invalid demonstration input/);
  });

  it("lets a demonstration task with its input block run", async () => {
    assert.equal(await taskInputProblem(contextOf("demonstration"), taskWith("Show the admin flow." + guideRequestBlock(request))), null);
  });

  it("asks nothing of agents without such a writer", async () => {
    assert.equal(await taskInputProblem(contextOf("better-research"), taskWith("Find the cause.")), null);
  });
});
