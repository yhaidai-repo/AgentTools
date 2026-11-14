import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { readAttachmentRef } from "./readSavedRefs";

// A database that answers the one select of the ATT reader with `rows`.
function dbOf(rows: unknown[]): PowerLoomDb {
  return { select: () => ({ from: () => ({ where: () => Promise.resolve(rows) }) }) } as unknown as PowerLoomDb;
}

const ref = { type: "ATT", id: "7" } as never;

describe("readAttachmentRef", () => {
  it("gives the text of a file that has some", async () => {
    assert.equal(await readAttachmentRef(dbOf([{ fileName: "a.txt", text: "hello", sizeBytes: 5 }]), "", ref), "hello");
  });

  it("says a file with no text is a binary file to inspect in the sandbox: no error, no garbage", async () => {
    const answer = await readAttachmentRef(dbOf([{ fileName: "share.zip", text: null, sizeBytes: 1_258_291 }]), "", ref);

    assert.equal(answer, "ATT-7 (share.zip) is a binary file (zip, 1.2 MB): copy it into the sandbox with sandbox_copy_attachment to inspect it. It has no text to read.");
  });

  it("says nothing for an attachment that does not exist", async () => {
    assert.equal(await readAttachmentRef(dbOf([]), "", ref), null);
  });
});
