import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import type { TechWriterDraft } from "./models/TechWriterDraft";
import { createTechWriterTools } from "./techWriterTools";
import { TechWriterWriter } from "./TechWriterWriter";
import { ReadLog } from "../evidence/ReadLog";
import type { AgentDeps } from "../models/AgentDeps";
import type { WriterTarget } from "../toolset/models/WriterTarget";

const DRAFT = "draft/pos-topic.md";
const NOTE = "pos/topic.md";

let root: string;

before(async () => {
  root = await mkdtemp(join(tmpdir(), "close-draft-"));
  await mkdir(join(root, "draft"));
  await mkdir(join(root, "pos"));
  await writeFile(join(root, DRAFT), "---\ntitle: Topic\n---\nFacts");
  await writeFile(join(root, NOTE), "---\ntitle: Topic\n---\nFacts");
});

after(() => rm(root, { recursive: true, force: true }));

function closing(input: Record<string, string>) {
  const draft: TechWriterDraft = { edits: [], findings: [], home: null, closure: null, summary: null };
  const tool = createTechWriterTools(draft, root, DRAFT).find((candidate) => candidate.name === "close_draft")!;

  return { draft, result: tool.handler({ path: DRAFT, supersededBy: NOTE, reason: "Every fact is in its Facts line", ...input }) };
}

// The database calls of a commit are accepted and ignored; what the vault is asked to do is recorded.
function spyDeps() {
  const calls: string[] = [];
  const saved: Record<string, unknown>[] = [];
  const writer = { deleteDraft: async (path: string) => void calls.push(`delete ${path}`), writeNote: async (path: string) => void calls.push(`write ${path}`), readNote: async () => null };
  const where = async () => [];
  const db = { update: () => ({ set: (values: Record<string, unknown>) => ({ where: async () => void saved.push(values) }) }), select: () => ({ from: () => ({ where }) }), insert: () => ({ values: async () => undefined }), execute: where };

  return { calls, saved, deps: { db, docsVault: writer, docsRoot: root, docsVaultName: "docs", vaults: null } as unknown as AgentDeps };
}

describe("close_draft", () => {
  it("refuses a note that does not exist", async () => {
    const { draft, result } = closing({ supersededBy: "pos/missing.md" });
    const answer = await result;

    assert.equal(answer.isError, true);
    assert.match(answer.text, /no note pos\/missing\.md/);
    assert.equal(draft.closure, null);
  });

  it("refuses an empty reason", async () => {
    const { draft, result } = closing({ reason: "   " });

    assert.equal((await result).isError, true);
    assert.equal(draft.closure, null);
  });

  it("refuses another draft than the task's, and a draft as the superseding note", async () => {
    assert.equal((await closing({ path: "draft/other.md" }).result).isError, true);
    assert.equal((await closing({ supersededBy: DRAFT }).result).isError, true);
  });

  it("deletes the draft when the run succeeds and records the note and the reason on the task", async () => {
    const { calls, saved, deps } = spyDeps();
    const writer = new TechWriterWriter(deps);
    const task = { id: "DT-001", kind: "docs", pbiId: null, vault: "docs", data: { draft: "pos-topic", path: DRAFT } };

    writer.tools(new ReadLog("Draft DT-001"));
    await writer.contextBlocks({ ...task, body: "pos-topic", title: "Merge" } as never).catch(() => undefined);

    const close = writer.tools(new ReadLog("Draft DT-001")).find((tool) => tool.name === "close_draft")!;

    await close.handler({ path: DRAFT, supersededBy: NOTE, reason: "Every fact is in its Facts line" });
    await writer.commit({ deps, task, runId: 7, handoffs: [], result: { body: "Nothing to merge" } } as unknown as WriterTarget);

    assert.deepEqual(calls, [`delete ${DRAFT}`]);
    assert.equal(writer.settlement(), null);
    assert.ok(saved.some((values) => /superseded by pos\/topic\.md: Every fact is in its Facts line/.test(String(values.resolution))));
  });
});
