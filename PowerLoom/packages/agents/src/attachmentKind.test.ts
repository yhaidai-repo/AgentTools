import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { noTextAnswer } from "@powerloom/core";
import { createTaskAttachmentTool } from "./attachmentTools";

// A database that answers the one select of read_attachment with `rows`.
function dbOf(rows: unknown[]): PowerLoomDb {
  return { select: () => ({ from: () => ({ where: () => Promise.resolve(rows) }) }) } as unknown as PowerLoomDb;
}

describe("noTextAnswer", () => {
  it("tells what a binary file is and what to do with it: no error, no garbage text", () => {
    assert.equal(noTextAnswer("ATT-4", "claude-skills-share.zip", 1_258_291), "ATT-4 (claude-skills-share.zip) is a binary file (zip, 1.2 MB): copy it into the sandbox with sandbox_copy_attachment to inspect it. It has no text to read.");
  });

  it("names the size in bytes, kilobytes or megabytes, and a file with no extension as such", () => {
    assert.match(noTextAnswer("ATT-1", "a.bin", 900), /\(bin, 900 bytes\)/);
    assert.match(noTextAnswer("ATT-1", "a.bin", 2048), /\(bin, 2\.0 KB\)/);
    assert.match(noTextAnswer("ATT-1", "LICENSE", 5 * 1024 * 1024), /\(no extension, 5\.0 MB\)/);
  });

  it("keeps the old answer for an image: it is not a file to inspect", () => {
    assert.equal(noTextAnswer("ATT-2", "shot.PNG", 4000), "ATT-2 (shot.PNG) has no text: images can't be read yet.");
  });
});

describe("read_attachment on a file with no text", () => {
  it("answers the binary-file text, not an error", async () => {
    const tool = createTaskAttachmentTool(dbOf([{ text: null, fileName: "x.zip", sizeBytes: 3000 }]), "GT-003");
    const result = await tool.handler({ id: "ATT-9", offset: 0 } as never);

    assert.equal(result.isError, undefined);
    assert.match(result.text, /ATT-9 \(x\.zip\) is a binary file \(zip, 2\.9 KB\): copy it into the sandbox with sandbox_copy_attachment/);
  });

  it("still gives the text of a file that has some, and says there is none for an id that is not on the task", async () => {
    const withText = await createTaskAttachmentTool(dbOf([{ text: "hello", fileName: "a.txt", sizeBytes: 5 }]), "GT-003").handler({ id: "ATT-1", offset: 0 } as never);
    const missing = await createTaskAttachmentTool(dbOf([]), "GT-003").handler({ id: "ATT-2", offset: 0 } as never);

    assert.ok(withText.text.startsWith("hello"));
    assert.deepEqual([missing.isError, missing.text], [true, "No attachment ATT-2 on GT-003."]);
  });
});
