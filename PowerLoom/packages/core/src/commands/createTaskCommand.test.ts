import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { z } from "zod";
import { readGuideRequest } from "../demonstrations/request";
import type { CommandContext } from "../models/CommandContext";
import { createTaskCommand } from "./createTaskCommand";
import { editTaskCommand } from "./editTaskCommand";
import { runCommand } from "./runCommand";
import { saveScheduleCommand } from "./saveScheduleCommand";

const task = { vault: "work", type: "demonstration", title: "Guide the admin flow", description: "Show turning the setting on and off." };
const demonstration = { mode: "local-stack", url: "http://localhost:5000/admin", branch: "feature/example", services: ["web"], audience: "Support", environment: "local", permittedActions: "view, toggle the setting", data: "seeded test data", owner: "Support" };

function recordingContext(sent: { description: string }[]): CommandContext {
  const created = async (value: { description: string }) => {
    sent.push(value);

    return { ok: true, value: { id: "XT-1", pbiId: null, name: "Guide", cron: "0 7 * * 1", enabled: true } };
  };

  return { actor: "human", db: null, powerloom: { createTask: created, saveSchedule: created } } as unknown as CommandContext;
}

describe("task_create with a run config", () => {
  function recording(sent: { runConfig?: unknown }[]): CommandContext {
    const created = async (value: { runConfig?: unknown }) => {
      sent.push(value);

      return { ok: true, value: { id: "DT-1", pbiId: null } };
    };

    return { actor: "human", db: null, powerloom: { createTask: created, saveSchedule: created } } as unknown as CommandContext;
  }

  const plain = { vault: "work", type: "planning", title: "Plan the export", description: "As CSV" };

  it("sends what the caller set and nothing for a plain task", async () => {
    const sent: { runConfig?: unknown }[] = [];

    await runCommand(createTaskCommand, recording(sent), { ...plain, runConfig: { approval: "auto", createTasks: ["planning"], mustHandOff: ["planning"] } });
    await runCommand(createTaskCommand, recording(sent), plain);

    assert.deepEqual(sent.map((task) => task.runConfig), [{ approval: "auto", createTasks: ["planning"], mustHandOff: ["planning"] }, null]);
  });

  it("names the flow a task waits for only when the caller says a flow starts for it next", async () => {
    const sent: { runConfig?: unknown; flowId?: unknown }[] = [];

    await runCommand(createTaskCommand, recording(sent), { ...plain, flowId: "FL-003" });
    await runCommand(createTaskCommand, recording(sent), plain);

    assert.deepEqual(sent.map((task) => task.flowId), ["FL-003", null]);
  });

  it("refuses an unknown approval mode and a run config on a schedule, creating nothing", async () => {
    const sent: { runConfig?: unknown }[] = [];

    const unknown = await runCommand(createTaskCommand, recording(sent), { ...plain, runConfig: { approval: "never" } });
    const scheduled = await runCommand(createTaskCommand, recording(sent), { ...plain, cron: "0 7 * * 1", runConfig: { approval: "auto" } });

    assert.equal(unknown.ok, false);
    assert.equal(scheduled.ok, false);
    assert.match(scheduled.ok ? "" : scheduled.error, /belongs to a task created now/);
    assert.equal(sent.length, 0);
  });

  it("describes the run config to MCP clients", () => {
    const schema = JSON.stringify(z.toJSONSchema(createTaskCommand.input, { io: "input" }));

    assert.match(schema, /createTasks/);
    assert.match(schema, /ask: the agent hands off a review/);
  });
});

describe("a task's text without acceptance criteria", () => {
  const plain = { vault: "work", type: "planning", title: "Plan the export", description: "As CSV" };

  it("creates a task and a schedule from the title and the instruction alone", async () => {
    const sent: Record<string, unknown>[] = [];

    const created = await runCommand(createTaskCommand, recordingContext(sent as never), plain);
    const scheduled = await runCommand(createTaskCommand, recordingContext(sent as never), { ...plain, cron: "0 7 * * 1" });

    assert.equal(created.ok, true);
    assert.equal(scheduled.ok, true);
    assert.deepEqual(sent.map((value) => "acceptanceCriteria" in value), [false, false]);
  });

  it("saves a schedule without criteria", async () => {
    const sent: Record<string, unknown>[] = [];

    const saved = await runCommand(saveScheduleCommand, recordingContext(sent as never), { vault: "work", name: "Plan the export", cron: "0 7 * * 1", type: "planning", description: "As CSV" });

    assert.equal(saved.ok, true);
    assert.equal("acceptanceCriteria" in sent[0], false);
  });

  it("edits a task's title and description only", () => {
    const edit = editTaskCommand.input.parse({ adoId: null, itemId: "PT-001", title: " Plan it ", description: "As CSV", acceptanceCriteria: "Ignored" });

    assert.deepEqual(edit, { adoId: null, itemId: "PT-001", title: "Plan it", description: "As CSV" });
  });
});

describe("task_create for a demonstration", () => {
  it("writes the demonstration inputs into the new task's description", async () => {
    const sent: { description: string }[] = [];

    const created = await runCommand(createTaskCommand, recordingContext(sent), { ...task, demonstration });

    assert.equal(created.ok, true);
    assert.deepEqual(readGuideRequest(sent[0].description).services, ["web"]);
  });

  it("refuses the task without its inputs, creating nothing", async () => {
    const sent: { description: string }[] = [];

    const created = await runCommand(createTaskCommand, recordingContext(sent), task);

    assert.equal(created.ok, false);
    assert.match(created.ok ? "" : created.error, /needs its inputs/);
    assert.equal(sent.length, 0);
  });

  it("gives a schedule's tasks the same input block", async () => {
    const sent: { description: string }[] = [];

    const saved = await runCommand(saveScheduleCommand, recordingContext(sent), { vault: "work", name: task.title, cron: "0 7 * * 1", type: task.type, description: task.description, demonstration });

    assert.equal(saved.ok, true);
    assert.equal(readGuideRequest(sent[0].description).branch, "feature/example");
  });

  it("describes the inputs to MCP clients", () => {
    const schema = JSON.stringify(z.toJSONSchema(createTaskCommand.input, { io: "input" }));

    assert.match(schema, /local DevHub stack/);
  });
});

describe("task_create with a model", () => {
  function recording(sent: { model?: unknown; effort?: unknown }[]): CommandContext {
    const created = async (value: { model?: unknown; effort?: unknown }) => {
      sent.push(value);

      return { ok: true, value: { id: "DT-1", pbiId: null, name: "Plan", cron: "0 7 * * 1", enabled: true } };
    };

    return { actor: "human", db: null, powerloom: { createTask: created, saveSchedule: created } } as unknown as CommandContext;
  }

  const plain = { vault: "work", type: "planning", title: "Plan the export", description: "As CSV" };

  it("sends a catalog model and its effort, and none for a plain task", async () => {
    const sent: { model?: unknown; effort?: unknown }[] = [];

    await runCommand(createTaskCommand, recording(sent), { ...plain, model: "gpt-6.1-sol", effort: "low" });
    await runCommand(createTaskCommand, recording(sent), plain);

    assert.deepEqual(sent.map((value) => [value.model, value.effort]), [["gpt-6.1-sol", "low"], [null, null]]);
  });

  it("refuses a model the catalog doesn't list and an effort without a model, sending nothing", async () => {
    const sent: { model?: unknown }[] = [];

    const unlisted = await runCommand(createTaskCommand, recording(sent), { ...plain, model: "claude-made-up" });
    const effortOnly = await runCommand(createTaskCommand, recording(sent), { ...plain, effort: "low" });

    assert.equal(unlisted.ok, false);
    assert.equal(effortOnly.ok, false);
    assert.equal(sent.length, 0);
  });

  it("keeps refusing a model on a schedule, while a schedule without one is made as before", async () => {
    const sent: { model?: unknown }[] = [];

    const withModel = await runCommand(createTaskCommand, recording(sent), { ...plain, cron: "0 7 * * 1", model: "claude-haiku-5-5" });
    const without = await runCommand(createTaskCommand, recording(sent), { ...plain, cron: "0 7 * * 1" });

    assert.equal(withModel.ok, false);
    assert.equal(without.ok, true);
    assert.equal(sent.length, 1);
  });
});

describe("task_create with a PC checkout", () => {
  function recording(sent: { pcCheckout?: unknown }[]): CommandContext {
    const created = async (value: { pcCheckout?: unknown }) => {
      sent.push(value);

      return { ok: true, value: { id: "DT-1", pbiId: null, name: "Plan", cron: "0 7 * * 1", enabled: true } };
    };

    return { actor: "human", db: null, powerloom: { createTask: created, saveSchedule: created } } as unknown as CommandContext;
  }

  const plain = { vault: "work", type: "planning", title: "Plan the export", description: "As CSV" };
  const checkout = "D:\\Projects\\Repo\\.claude\\worktrees\\feature-x";

  it("sends the checkout trimmed, and none for a plain task", async () => {
    const sent: { pcCheckout?: unknown }[] = [];

    await runCommand(createTaskCommand, recording(sent), { ...plain, pcCheckout: ` ${checkout} ` });
    await runCommand(createTaskCommand, recording(sent), plain);

    assert.deepEqual(sent.map((value) => value.pcCheckout), [checkout, null]);
  });

  it("refuses a checkout on a schedule, sending nothing", async () => {
    const sent: { pcCheckout?: unknown }[] = [];

    const scheduled = await runCommand(createTaskCommand, recording(sent), { ...plain, cron: "0 7 * * 1", pcCheckout: checkout });

    assert.equal(scheduled.ok, false);
    assert.match(scheduled.ok ? "" : scheduled.error, /A PC checkout belongs to a task created now/);
    assert.equal(sent.length, 0);
  });

  it("tells MCP clients to ask the user for it", () => {
    const schema = JSON.stringify(z.toJSONSchema(createTaskCommand.input, { io: "input" }));

    assert.match(schema, /Read PC checkouts/);
    assert.match(schema, /Never invent it: ask the user/);
  });
});
