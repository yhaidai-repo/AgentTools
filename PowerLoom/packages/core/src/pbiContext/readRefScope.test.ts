import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { readRefAction } from "../actions/readRefAction";
import type { ActionContext } from "../models/ActionContext";
import { ownedRecordsDb } from "../testing/ownedRecordsDb";
import { readRef } from "./readRef";

type Recorded = { db: PowerLoomDb; selects: () => number };

// A database where every query finds nothing; it counts the queries, so a test sees whether a reader ran after the check.
function emptyDb(): Recorded {
  let selects = 0;
  const query: Record<string, unknown> = {};

  for (const step of ["from", "leftJoin", "innerJoin", "where", "orderBy", "limit"]) {
    query[step] = () => query;
  }

  query.then = (resolve: (rows: unknown[]) => unknown) => resolve([]);

  const db = { select: () => (selects++, query) } as unknown as PowerLoomDb;

  return { db, selects: () => selects };
}

describe("a reference read inside a vault", () => {
  it("stops at the ownership check when the vault doesn't own the reference, answering as for a missing one", async () => {
    for (const ref of ["TASK-RT-1-001", "RUN-4", "RESULT-9", "PBI-3", "FX-2", "ATT-5", "DRAFT-6", "TC-7"]) {
      const recorded = emptyDb();
      const read = await readRef(recorded.db, "", ref, { vaults: ["work"] });

      assert.deepEqual(read, { ok: false, error: `Nothing found for ${ref}. Use a reference exactly as a PBI context lists it.` }, ref);
      assert.equal(recorded.selects(), 1, ref);
    }
  });

  it("gives a chat or a run nothing but that answer: no text and no file", async () => {
    const recorded = emptyDb();
    const read = await readRefAction.run({ db: recorded.db, backlogMount: "", sessionVault: "work" } as ActionContext, { ref: "RUN-4" });

    assert.deepEqual(read, { ok: false, error: "Nothing found for RUN-4. Use a reference exactly as a PBI context lists it." });
  });

  it("checks no ownership for a caller with no vault, which reads every vault", async () => {
    const recorded = emptyDb();

    await readRef(recorded.db, "", "RESULT-9");

    assert.equal(recorded.selects(), 1);
  });

  it("checks no ownership for a reference that isn't one", async () => {
    const recorded = emptyDb();
    const read = await readRef(recorded.db, "", "not a ref", { vaults: ["work"] });

    assert.equal(read.ok, false);
    assert.equal(recorded.selects(), 0);
  });

  it("gives a chat the references of every vault its Other vaults for chats setting allows, and another vault's answers as missing", async () => {
    const db = ownedRecordsDb({ "5": "personal", "6": "other" }, [{ fileName: "spec.txt", text: "att-canary", sizeBytes: 10 }]);
    const chat = { db, backlogMount: "", sessionVault: "work", allowedVaults: async () => ["work", "personal"] } as unknown as ActionContext;

    const allowed = await readRefAction.run(chat, { ref: "ATT-5" });
    const foreign = await readRefAction.run(chat, { ref: "ATT-6" });

    assert.equal(allowed.ok && allowed.value.text, "att-canary");
    assert.deepEqual(foreign, { ok: false, error: "Nothing found for ATT-6. Use a reference exactly as a PBI context lists it." });
  });

  it("keeps a caller without the setting, an agent run, to its own vault", async () => {
    const db = ownedRecordsDb({ "5": "personal" }, [{ fileName: "spec.txt", text: "att-canary", sizeBytes: 10 }]);

    const read = await readRefAction.run({ db, backlogMount: "", sessionVault: "work" } as ActionContext, { ref: "ATT-5" });

    assert.equal(read.ok, false);
  });
});
