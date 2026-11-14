import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ACCEPT_ANY_FILE, MAX_ATTACHMENT_BYTES } from "./limits";
import { extractAttachmentText } from "./extractAttachmentText";

const file = (fileName: string, bytes: Buffer) => ({ fileName, contentType: "application/octet-stream", bytes });

describe("extractAttachmentText", () => {
  it("reads the types it has a reader for, as text", async () => {
    assert.deepEqual(await extractAttachmentText(file("notes.md", Buffer.from("# Hi\n"))), { ok: true, text: "# Hi" });
    assert.deepEqual(await extractAttachmentText(file("data.csv", Buffer.from("a,b\n1,2\n"))), { ok: true, text: "a,b\n1,2" });
  });

  it("stores an image, an archive and a program as bytes with no text, and refuses none of them for its type", async () => {
    for (const name of ["shot.png", "claude-skills-share.zip", "tool.exe", "data.bin", "backup.7z", "payload.tar.gz", "no-extension", "weird.XYZ"]) {
      assert.deepEqual(await extractAttachmentText(file(name, Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 255]))), { ok: true, text: null }, name);
    }
  });

  it("still refuses an empty file and one over the size limit, and a file of a known type it cannot read, with the reason", async () => {
    const empty = await extractAttachmentText(file("empty.zip", Buffer.alloc(0)));
    const big = await extractAttachmentText(file("big.iso", Buffer.alloc(MAX_ATTACHMENT_BYTES + 1)));
    const broken = await extractAttachmentText(file("fake.txt", Buffer.from([0xff, 0xfe, 0xc0, 0xc0])));

    assert.deepEqual(empty, { ok: false, error: "empty.zip is empty." });
    assert.deepEqual(big, { ok: false, error: "big.iso is larger than 20 MB." });
    assert.equal(broken.ok, false);
    assert.doesNotMatch(broken.ok ? "" : broken.error, /unsupported file type/);
  });

  it("offers every file in a file picker: an empty accept list", () => {
    assert.equal(ACCEPT_ANY_FILE, "");
  });
});
