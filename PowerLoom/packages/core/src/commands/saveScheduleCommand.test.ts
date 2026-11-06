import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { z } from "zod";
import type { CommandContext } from "../models/CommandContext";
import type { TaskScheduleInput } from "../models/TaskScheduleInput";
import { runCommand } from "./runCommand";
import { saveScheduleCommand } from "./saveScheduleCommand";

const schedule = { vault: "work", name: "Nightly report", cron: "0 7 * * 1", description: "Check the retries", acceptanceCriteria: "Lists every retry" };

function recordingContext(sent: TaskScheduleInput[]): CommandContext {
  const saved = async (value: TaskScheduleInput) => {
    sent.push(value);

    return { ok: true, value: { id: 1, name: value.name, cron: value.cron, enabled: value.enabled, flowId: value.flowId } };
  };

  return { actor: "human", db: null, powerloom: { saveSchedule: saved } } as unknown as CommandContext;
}

describe("schedule_save for a flow", () => {
  it("sends the flow and no task type", async () => {
    const sent: TaskScheduleInput[] = [];

    const saved = await runCommand(saveScheduleCommand, recordingContext(sent), { ...schedule, flowId: "FL-001" });

    assert.equal(saved.ok, true);
    assert.deepEqual([sent[0].flowId, sent[0].taskType, sent[0].id], ["FL-001", "", null]);
  });

  it("sends no flow for a schedule by task type", async () => {
    const sent: TaskScheduleInput[] = [];

    await runCommand(saveScheduleCommand, recordingContext(sent), { ...schedule, type: "research" });

    assert.deepEqual([sent[0].flowId, sent[0].taskType], [null, "research"]);
  });

  it("sends a schedule that is switched off as off, and a new one as on when it says nothing", async () => {
    const sent: TaskScheduleInput[] = [];

    await runCommand(saveScheduleCommand, recordingContext(sent), { ...schedule, flowId: "FL-001", enabled: false });
    await runCommand(saveScheduleCommand, recordingContext(sent), { ...schedule, flowId: "FL-001" });

    assert.deepEqual(sent.map((value) => value.enabled), [false, true]);
  });

  it("refuses a new schedule that names neither a type nor a flow, saving nothing", async () => {
    const sent: TaskScheduleInput[] = [];

    const saved = await runCommand(saveScheduleCommand, recordingContext(sent), schedule);

    assert.equal(saved.ok, false);
    assert.match(saved.ok ? "" : saved.error, /needs a task type or a flow/);
    assert.equal(sent.length, 0);
  });

  it("describes the flow to MCP clients", () => {
    const schema = JSON.stringify(z.toJSONSchema(saveScheduleCommand.input, { io: "input" }));

    assert.match(schema, /flow each tick runs/);
  });
});
