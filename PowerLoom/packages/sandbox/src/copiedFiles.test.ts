import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { COPIED_FILES_DIR, MAX_COPIED_FILE_BYTES, copiedNameFor, copiedNameRefusal } from "./copiedFiles";

describe("copiedNameRefusal", () => {
  it("accepts one plain name", () => {
    for (const name of ["invoice.zip", "ATT-12-invoice.zip", "report v2 final.txt", "a", "x.tar.gz", "A_b-c.d"]) {
      assert.equal(copiedNameRefusal(name), null, name);
    }
  });

  it("refuses a folder, a `..`, an absolute path, a drive, a hidden or option-looking name, and an empty or long one", () => {
    for (const name of ["", "../x", "..", "a/..", "a/b", "/etc/passwd", "\\windows\\x", "C:\\x", "C:x", ".hidden", "-rf", " x", "a\nb", "a\u0000b", "x".repeat(121), "a..b", "$(id)", "a;b", "a'b"]) {
      assert.notEqual(copiedNameRefusal(name), null, JSON.stringify(name));
    }
  });
});

describe("copiedNameFor", () => {
  it("makes the attachment's own name a name that passes, with the prefix in front and its extension kept", () => {
    assert.equal(copiedNameFor("invoice.zip", "ATT-12"), "ATT-12-invoice.zip");
    assert.equal(copiedNameFor("My Report (final) 2026.xlsx", "ATT-3"), "ATT-3-My Report _final_ 2026.xlsx");
  });

  it("keeps only the last part of a path, and turns `..` and odd characters into `_`", () => {
    assert.equal(copiedNameFor("../../etc/passwd", "ATT-1"), "ATT-1-passwd");
    assert.equal(copiedNameFor("C:\\Users\\x\\evil..exe", "ATT-2"), "ATT-2-evil_exe");
    assert.equal(copiedNameFor("$(id);rm.txt", "ATT-4"), "ATT-4-id__rm.txt");
    assert.equal(copiedNameFor("...", "ATT-5"), "ATT-5-file");
    assert.equal(copiedNameFor("", "ATT-6"), "ATT-6-file");
  });

  it("always passes its own check, whatever the name, and is cut to the length that is allowed with the extension kept", () => {
    for (const name of ["", ".", "..", "////", "a".repeat(500) + ".pdf", "\u202etxt.exe", "naïve ✓.docx", "-rf", ".bashrc"]) {
      const made = copiedNameFor(name, "ATT-123456");

      assert.equal(copiedNameRefusal(made), null, `${JSON.stringify(name)} -> ${made}`);
    }

    assert.ok(copiedNameFor("a".repeat(500) + ".pdf", "ATT-1").endsWith(".pdf"));
  });
});

describe("the copied files' place and cap", () => {
  it("is the sandbox's own workspace, not a repo, and a cap in megabytes", () => {
    assert.equal(COPIED_FILES_DIR, "/workspace/files");
    assert.equal(MAX_COPIED_FILE_BYTES, 20 * 1024 * 1024);
  });
});
