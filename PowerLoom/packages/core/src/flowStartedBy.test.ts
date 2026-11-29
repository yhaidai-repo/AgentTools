import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { startedByOf } from "./flowStartedBy";

describe("what started an execution", () => {
  it("is nothing for a run by hand", () => {
    assert.equal(startedByOf(null), null);
  });

  it("names the bugs of a batch, the PBI or ADO Task, and the pull request", () => {
    const bugs = { trigger: "ado.newBug" as const, subjectKey: "100:abc", payload: { pbiId: 100, bugs: [{ adoId: 101 }, { adoId: 102 }] } };

    assert.deepEqual(startedByOf(bugs), { trigger: "ado.newBug", subject: "101, 102" });
    assert.deepEqual(startedByOf({ trigger: "ado.newPbi", subjectKey: "55", payload: { pbiId: 55 } }), { trigger: "ado.newPbi", subject: "55" });
    assert.deepEqual(startedByOf({ trigger: "ado.newPbi", subjectKey: "77", payload: { pbiId: 5 } }), { trigger: "ado.newPbi", subject: "77" });
    assert.deepEqual(startedByOf({ trigger: "pr.newComment", subjectKey: "9:1:abc", payload: { prId: 9 } }), { trigger: "pr.newComment", subject: "9" });
    assert.deepEqual(startedByOf({ trigger: "ado.newBug", subjectKey: "100:abc", payload: { pbiId: 100 } }), { trigger: "ado.newBug", subject: "100" });
  });

  it("names a mail by its subject, else by its key", () => {
    const mail = { trigger: "mail.new" as const, subjectKey: "mbx-1:m1:FL-001", payload: { mail: { subject: " Invoice 7 " } } };

    assert.deepEqual(startedByOf(mail), { trigger: "mail.new", subject: "Invoice 7" });
    assert.deepEqual(startedByOf({ ...mail, payload: {} }), { trigger: "mail.new", subject: "mbx-1:m1:FL-001" });
  });

  it("names a scheduled run by its task's title, else by its key", () => {
    const tick = { trigger: "schedule" as const, subjectKey: "FL-001:202612020000", payload: { title: " Daily report 2026-12-02 " } };

    assert.deepEqual(startedByOf(tick), { trigger: "schedule", subject: "Daily report 2026-12-02" });
    assert.deepEqual(startedByOf({ ...tick, payload: {} }), { trigger: "schedule", subject: "FL-001:202612020000" });
  });

  it("names a draft by its name, else by its key", () => {
    const draft = { trigger: "vault.newDraft" as const, subjectKey: "pos-topic", payload: { draft: { name: " pos-topic-note " } } };

    assert.deepEqual(startedByOf(draft), { trigger: "vault.newDraft", subject: "pos-topic-note" });
    assert.deepEqual(startedByOf({ ...draft, payload: {} }), { trigger: "vault.newDraft", subject: "pos-topic" });
  });
});
