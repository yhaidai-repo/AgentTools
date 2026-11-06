import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GLOBAL_SENSITIVE_TYPES, guideRequestBlock, guideRequestSchema } from "@powerloom/core";
import type { TaskContext } from "../models/TaskContext";
import { DemonstrationWriter } from "./DemonstrationWriter";

const REQUEST = guideRequestSchema.parse({
  mode: "remote-url", url: "https://app.example.test/settings", allowedOrigins: ["https://app.example.test"],
  audience: "Users", environment: "Development", permittedActions: "Read only", data: "Demo data", owner: "Owner",
});
const BODY = "Show the page" + guideRequestBlock(REQUEST);
const OLD_REPORT = { status: "blocked", blockers: ["The gate failed"], markdown: "# Old report" };

// A database whose previous-package query answers with `previous` and is counted; the vault's settings read finds nothing.
function writerWith(previous: unknown[] = []) {
  const reads = { count: 0 };
  const query = { from: () => query, where: () => query, orderBy: () => query, limit: async () => previous };
  const settings = { from: () => ({ where: async () => [] }) };
  const db = {
    select: (columns?: unknown) => {
      if (columns === undefined) {
        return settings;
      }

      reads.count++;

      return query;
    },
  };

  return { writer: new DemonstrationWriter({ deps: { db } } as unknown as TaskContext), reads };
}

function task(data: unknown, startOver: boolean) {
  return { id: "XT-1", body: BODY, data, startOver } as never;
}

async function savedCheckpoint() {
  const { writer } = writerWith();

  await writer.contextBlocks(task({}, false), { runId: 1 } as never);

  const { requestHash } = writer.commitDraft() as { requestHash: string };

  return { requestHash, images: [{ name: "old.png" }], report: OLD_REPORT, gateReports: [{ scenario: "old", passed: false }] };
}

describe("demonstration writer", () => {
  it("keeps the checkpoint and shows the previous package on a re-run", async () => {
    const { writer } = writerWith([{ id: "SG-1", data: {} }]);
    const blocks = await writer.contextBlocks(task({ guideCheckpoint: await savedCheckpoint() }, false), { runId: 2 } as never);
    const checkpoint = writer.commitDraft() as { report: { status: string } | null };

    assert.equal(checkpoint.report?.status, "partial");
    assert.match(blocks.join(), /<previous-package>/);
  });

  it("starts over from nothing: no old report, images, gate reports or previous package", async () => {
    const { writer, reads } = writerWith([{ id: "SG-1", data: {} }]);
    const blocks = await writer.contextBlocks(task({ guideCheckpoint: await savedCheckpoint() }, true), { runId: 2 } as never);
    const checkpoint = writer.commitDraft() as { report: unknown; images: unknown[]; gateReports: unknown[] };

    assert.equal(checkpoint.report, null);
    assert.deepEqual(checkpoint.images, []);
    assert.deepEqual(checkpoint.gateReports, []);
    assert.equal(reads.count, 0);
    assert.doesNotMatch(blocks.join(), /<previous-package>/);
    assert.equal(writer.settlement()?.kind, "missing");
  });

  it("hands the capture the global types when the vault and the task add none", async () => {
    const { writer } = writerWith();

    await writer.contextBlocks(task({}, false), { runId: 1 } as never);

    assert.deepEqual(writer.capture.sensitiveTypes, [...GLOBAL_SENSITIVE_TYPES]);
  });

  it("won't let the run say complete until the guide is ready", async () => {
    const { writer } = writerWith();

    await writer.contextBlocks(task({}, false), { runId: 2 } as never);

    assert.match(writer.completionProblem()!, /isn't ready/);
  });
});
