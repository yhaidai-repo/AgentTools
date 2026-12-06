import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import type { ActionContext } from "../models/ActionContext";
import { ownedRecordsDb } from "../testing/ownedRecordsDb";
import { textPage } from "../textPages";
import { readAttachmentAction } from "./readAttachmentAction";

const FILE = { text: "canary upload", fileName: "spec.txt", sizeBytes: 13 };

type Recorded = { db: PowerLoomDb; selects: () => number };

// A database holding one upload of PBI-7: the vault check (the query that ends in limit(1)) finds the PBI when `owned`,
// and every other query reads the upload. It counts the queries, so a test sees whether the upload was read.
function uploadDb(owned: boolean): Recorded {
  let selects = 0;
  const query: Record<string, unknown> = {
    from: () => query,
    where: () => query,
    limit: async () => (owned ? [{ id: 7 }] : []),
    then: (resolve: (rows: unknown[]) => unknown) => resolve([FILE]),
  };
  const db = { select: () => (selects++, query) } as unknown as PowerLoomDb;

  return { db, selects: () => selects };
}

function read(recorded: Recorded, sessionVault?: string) {
  const context = { db: recorded.db, backlogMount: "", ...(sessionVault ? { sessionVault } : {}) } as ActionContext;

  return readAttachmentAction.run(context, { pbiId: 7, id: "ATT-3", offset: 0 });
}

describe("read_attachment by PBI", () => {
  it("reads an upload of a PBI the session's vault owns", async () => {
    const recorded = uploadDb(true);
    const answer = await read(recorded, "work");

    assert.deepEqual(answer, { ok: true, value: { text: textPage(FILE.text, 0) } });
    assert.equal(recorded.selects(), 2);
  });

  it("refuses another vault's PBI without reading the upload, naming no file", async () => {
    const recorded = uploadDb(false);
    const answer = await read(recorded, "work");

    assert.deepEqual(answer, { ok: false, error: "No PBI-7 in vault work." });
    assert.equal(recorded.selects(), 1);
  });

  it("checks no vault for a caller with none (the web, or a run's tool whose PBI is fixed)", async () => {
    const recorded = uploadDb(false);
    const answer = await read(recorded);

    assert.deepEqual(answer, { ok: true, value: { text: textPage(FILE.text, 0) } });
    assert.equal(recorded.selects(), 1);
  });

  it("reads an upload of a PBI in a vault the Other vaults for chats setting allows, and names the vaults when none owns it", async () => {
    const db = ownedRecordsDb({ "7": "personal" }, [FILE]);
    const chat = (allowed: string[]) => ({ db, backlogMount: "", sessionVault: "work", allowedVaults: async () => allowed }) as unknown as ActionContext;

    const allowed = await readAttachmentAction.run(chat(["work", "personal"]), { pbiId: 7, id: "ATT-3", offset: 0 });
    const refused = await readAttachmentAction.run(chat(["work", "other"]), { pbiId: 7, id: "ATT-3", offset: 0 });

    assert.deepEqual(allowed, { ok: true, value: { text: textPage(FILE.text, 0) } });
    assert.deepEqual(refused, { ok: false, error: "No PBI-7 in vaults work, other." });
  });
});
