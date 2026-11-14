import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Outcome } from "@powerloom/core";
import type { NewTaskSteps } from "@/models/NewTaskSteps";
import type { Upload } from "@/models/Upload";
import { createAndRun, createTaskWithFiles } from "./createAndRun";

const zip: Upload = { fileName: "bundle.zip", contentType: "application/zip", bytes: new Uint8Array([0x50, 0x4b, 0x03, 0x04]) };
const notes: Upload = { fileName: "notes.md", contentType: "text/markdown", bytes: new TextEncoder().encode("# Notes") };

// The steps as a test drives them: what each was called with, and the flow's answer.
function stepsAnswering(flow: Outcome<{ executionId: string }>, filesError: string | null = null) {
  const calls: string[] = [];
  const steps: NewTaskSteps = {
    checkFiles: async (files) => (files.some((file) => file.fileName.endsWith(".zip")) ? "bundle.zip: unsupported file type." : null),
    createTask: async () => {
      calls.push("create");

      return { ok: true, value: "GT-003" };
    },
    attachFiles: async (taskId, files) => {
      calls.push(`attach ${taskId} ${files.map((file) => file.fileName).join(",")}`);

      return filesError;
    },
    runFlow: async (taskId) => {
      calls.push(`run ${taskId}`);

      return flow;
    },
  };

  return { steps, calls };
}

describe("createAndRun", () => {
  it("creates no task when a file would be refused, and says which", async () => {
    const { steps, calls } = stepsAnswering({ ok: true, value: { executionId: "FX-001" } });

    const result = await createAndRun(steps, [notes, zip]);

    assert.deepEqual(calls, []);
    assert.equal(result.ok, false);
    assert.match(result.ok ? "" : result.message, /^bundle\.zip: unsupported file type/);
    assert.equal(result.ok ? "" : result.taskId, null);
  });

  it("leaves the task as created, blocked for the flow, and links it when the flow refuses to start", async () => {
    const { steps, calls } = stepsAnswering({ ok: false, error: "The flow is already running." });

    const result = await createAndRun(steps, [notes]);

    assert.deepEqual(calls, ["create", "attach GT-003 notes.md", "run GT-003"]);
    assert.deepEqual(result, { ok: false, message: "The flow is already running.", taskId: "GT-003" });
  });

  it("gives the execution that runs the task when the flow starts", async () => {
    const { steps } = stepsAnswering({ ok: true, value: { executionId: "FX-001" } });

    assert.deepEqual(await createAndRun(steps, [notes]), { ok: true, executionId: "FX-001" });
  });

  it("starts no flow when the backend refuses the files after all, and keeps the task", async () => {
    const { steps, calls } = stepsAnswering({ ok: true, value: { executionId: "FX-001" } }, "notes.md could not be read.");

    const result = await createAndRun(steps, [notes]);

    assert.deepEqual(calls, ["create", "attach GT-003 notes.md"]);
    assert.equal(result.ok ? null : result.taskId, "GT-003");
  });
});

describe("createTaskWithFiles", () => {
  it("creates the task and attaches its files when they are all taken", async () => {
    const { steps, calls } = stepsAnswering({ ok: true, value: { executionId: "FX-001" } });

    assert.deepEqual(await createTaskWithFiles(steps, [notes]), { ok: true, taskId: "GT-003" });
    assert.deepEqual(calls, ["create", "attach GT-003 notes.md"]);
  });
});
