import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { attachment, type PowerLoomDb } from "@powerloom/db";
import { pbiAttachmentResponse } from "./pbiAttachmentResponse";

const STORED = { id: 3, pbiId: 7, fileName: "Spec ü.txt", contentType: "text/plain", content: Buffer.from("hello") };

// The database answers by table: `pbiRows` for the PBI of the vault, the stored file for attachments.
function fakeDb(pbiRows: unknown[]): PowerLoomDb {
  const rowsOf = (table: unknown) => (table === attachment ? [STORED] : pbiRows);
  const select = () => ({ from: (table: unknown) => ({ where: async () => rowsOf(table) }) });

  return { select } as unknown as PowerLoomDb;
}

describe("pbiAttachmentResponse", () => {
  it("is not found when the vault has no such PBI", async () => {
    const response = await pbiAttachmentResponse(fakeDb([]), "other", 7, 3);

    assert.equal(response.status, 404);
  });

  it("is not found without a vault", async () => {
    const response = await pbiAttachmentResponse(fakeDb([{ adoId: 7 }]), null, 7, 3);

    assert.equal(response.status, 404);
  });

  it("sends the file with its encoded name", async () => {
    const response = await pbiAttachmentResponse(fakeDb([{ adoId: 7 }]), "main", 7, 3);

    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Content-Type"), "text/plain");
    assert.equal(response.headers.get("Content-Disposition"), `attachment; filename*=UTF-8''Spec%20%C3%BC.txt`);
    assert.equal(await response.text(), "hello");
  });
});
