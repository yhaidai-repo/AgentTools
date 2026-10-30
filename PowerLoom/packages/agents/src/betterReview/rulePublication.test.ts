import assert from "node:assert/strict";
import { it } from "node:test";
import { parseReviewRules } from "@powerloom/core";
import { codeReview } from "@powerloom/db";
import type { AgentDeps } from "../models/AgentDeps";
import type { BetterReviewRun } from "./models/BetterReviewRun";
import { commitBetterReview, saveRules } from "./commitBetterReview";
import { appendReviewRules } from "./reviewRules";

function fixture(initialNote = "# Existing rules\n\nHuman text.\n") {
  let note = initialNote;
  let editsAfterRead = 0;
  let failWrite = false;
  let failDb = false;
  let concurrentEdit = false;
  let tail = Promise.resolve();
  const db = {
    select: () => ({ from: (table: unknown) => ({ where: () => Object.assign(Promise.resolve([]), { for: async () => table === codeReview ? [{ id: 7 }] : [] }) }) }),
    update: (table: unknown) => ({ set: () => ({ where: async () => { if (table === codeReview && failDb) throw new Error("synthetic database failure"); } }) }),
    insert: () => ({ values: () => ({ onConflictDoNothing: async () => undefined }) }),
    execute: async () => undefined,
    transaction: (action: (tx: unknown) => Promise<any>) => {
      const result = tail.then(() => action({ ...db, transaction: (nested: (tx: unknown) => Promise<any>) => nested(db) }));
      tail = result.catch(() => undefined);
      return result;
    },
  };
  const deps = { db, docsVaultName: "demo", docsVault: {
    readNote: async () => {
      const read = note;

      if (editsAfterRead > 0) {
        note += "\nHuman edit after the read.\n";
        editsAfterRead--;
      }

      return read;
    },
    appendNote: async (_path: string, suffix: string) => {
      if (failWrite) throw new Error("synthetic note failure");
      if (concurrentEdit) { note += "\nConcurrent human edit.\n"; concurrentEdit = false; }
      note += suffix;
    },
    writeNote: async (_path: string, content: string) => {
      note = content;
    },
  } } as unknown as AgentDeps;
  const run = { context: { pr: { id: 7, sourceCommit: "head", iteration: 1, origin: "github" }, repo: { name: "Demo" }, rules: { path: "review-rules/Demo.md" }, otherReviews: {} }, checkout: { sourceCommit: "head" }, outdatedIds: [], mode: "full", draft: { comments: [], updates: [], reviewerNotes: [], result: { assessment: "Synthetic", verdict: "ready", goals: [], criteria: [], risks: [], notReviewed: [], businessLogic: "Synthetic" }, rules: [{ kind: "decision", rule: "Synthetic decision", appliesTo: "Demo", reason: "Synthetic", source: "PR 7, RC-7-001", sourceText: "Synthetic answer" }] } } as unknown as BetterReviewRun;
  return { deps, run, note: () => note, failWrite: (value: boolean) => { failWrite = value; }, failDb: (value: boolean) => { failDb = value; }, edit: () => { concurrentEdit = true; }, editAfterReads: (count: number) => { editsAfterRead = count; } };
}

const SAME_DECISION = { kind: "decision" as const, rule: "Synthetic decision", appliesTo: "Demo", reason: "Synthetic", source: "PR 6, RC-6-001", sourceText: "Synthetic answer" };

it("recovers publication after a later review DB failure without duplicating the rule", async () => {
  const state = fixture();
  state.failDb(true);
  state.edit();
  await assert.rejects(commitBetterReview(state.deps, { id: "RT-7" } as any, state.run, 1, []), /database failure/);
  assert.equal(parseReviewRules(state.note()).length, 1);
  state.failDb(false);
  await commitBetterReview(state.deps, { id: "RT-7" } as any, state.run, 2, []);
  assert.equal(parseReviewRules(state.note()).length, 1);
  assert.match(state.note(), /Human text/);
  assert.match(state.note(), /Concurrent human edit/);
});

it("retries a note-write failure and serializes same-decision publication", async () => {
  const state = fixture();
  state.failWrite(true);
  await assert.rejects(saveRules(state.deps, state.run, 1, "RT-7"), /note failure/);
  assert.equal(parseReviewRules(state.note()).length, 0);
  state.failWrite(false);
  const receipts = await Promise.all([saveRules(state.deps, state.run, 1, "RT-7"), saveRules(state.deps, state.run, 2, "RT-7")]);
  assert.deepEqual(receipts.map(receipt => receipt.ids), [["RV-001"], ["RV-001"]]);
  assert.equal(parseReviewRules(state.note()).length, 1);
});

it("adds the source to the same rule the note has, once, and keeps a person's edit made after the read", async () => {
  const state = fixture(appendReviewRules(null, "Demo", [SAME_DECISION], "2026-10-16").text);

  state.editAfterReads(1);

  const receipt = await saveRules(state.deps, state.run, 3, "RT-7");
  const again = await saveRules(state.deps, state.run, 4, "RT-7");
  const rules = parseReviewRules(state.note());

  assert.deepEqual([receipt.ids, again.ids], [["RV-001"], ["RV-001"]]);
  assert.equal(rules.length, 1);
  assert.match(rules[0].text, /^- Source: PR 6, RC-6-001; PR 7, RC-7-001 \(RUN-3\)$/m);
  assert.match(state.note(), /Human edit after the read/);
});

it("gives up when the note keeps changing before a rewrite", async () => {
  const state = fixture(appendReviewRules(null, "Demo", [SAME_DECISION], "2026-10-16").text);

  state.editAfterReads(10);

  await assert.rejects(saveRules(state.deps, state.run, 3, "RT-7"), /kept changing/);
});
