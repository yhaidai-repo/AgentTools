import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { readAdminText } from "./gitAdminFile";
import { WorktreeFsError } from "./WorktreeFsError";

const roots: string[] = [];
const SECRET = "SEKRIT-from-a-file-the-link-leads-to";

function adminFolder(): { admin: string; secret: string } {
  const root = mkdtempSync(join(tmpdir(), "admin-file-"));
  const admin = join(root, "admin");

  roots.push(root);
  mkdirSync(admin);
  writeFileSync(join(root, "secret.txt"), SECRET);

  return { admin, secret: join(root, "secret.txt") };
}

function canLink(): boolean {
  const { admin, secret } = adminFolder();

  try {
    symlinkSync(secret, join(admin, "probe"));

    return true;
  } catch {
    return false;
  }
}

const linkable = canLink();

afterEach(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }));
});

describe("readAdminText", () => {
  it("reads a small plain file and says null for a missing one", async () => {
    const { admin } = adminFolder();

    writeFileSync(join(admin, "gitdir"), "/repo-cache/x/.git/worktrees/y/.git\n");

    assert.equal(await readAdminText(join(admin, "gitdir")), "/repo-cache/x/.git/worktrees/y/.git\n");
    assert.equal(await readAdminText(join(admin, "locked")), null);
  });

  it("refuses a file over the size cap and a folder, naming the file and never what is in it", async () => {
    const { admin } = adminFolder();

    writeFileSync(join(admin, "locked"), `${SECRET} ${"x".repeat(100)}`);
    mkdirSync(join(admin, "HEAD"));

    const big = await readAdminText(join(admin, "locked"), 50).catch((error: Error) => error);
    const folder = await readAdminText(join(admin, "HEAD")).catch((error: Error) => error);

    assert.ok(big instanceof WorktreeFsError && folder instanceof WorktreeFsError);
    assert.match(big.message, /^locked in a git folder is larger than 50 bytes/);
    assert.match(folder.message, /^HEAD in a git folder is not a plain file/);
    assert.equal(big.message.includes(SECRET), false);
  });

  it("refuses a link, and the error holds the link's name, not what it leads to", { skip: !linkable }, async () => {
    const { admin, secret } = adminFolder();

    symlinkSync(secret, join(admin, "locked"));

    const error = await readAdminText(join(admin, "locked")).catch((caught: Error) => caught);

    assert.ok(error instanceof WorktreeFsError);
    assert.match(error.message, /^locked in a git folder is not a plain file/);
    assert.equal(error.message.includes(SECRET), false);
    assert.equal(error.message.includes("secret.txt"), false);
  });
});
