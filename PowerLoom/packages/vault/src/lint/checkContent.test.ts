import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { rm } from "node:fs/promises";
import { describe, it, type TestContext } from "node:test";
import type { LintRun } from "../models/LintRun";
import { checkContent } from "./checkContent";
import { makeVault, note } from "./testVault";

const PATH = "shop/shop-orders.md";
const COMMITTED = note("See [[gone]].");

// A vault in git whose committed note already has one broken link.
async function committedVault(t: TestContext): Promise<string> {
  const root = await makeVault({ [PATH]: COMMITTED });
  const git = (...args: string[]) => execFileSync("git", ["-C", root, "-c", "user.name=t", "-c", "user.email=t@t", ...args]);

  t.after(() => rm(root, { recursive: true, force: true }));
  git("init", "-q");
  git("add", "-A");
  git("commit", "-qm", "start");

  return root;
}

function messagesOf(run: LintRun): string[] {
  assert.ok("files" in run, JSON.stringify(run));

  return run.files.flatMap((file) => file.issues.map((issue) => `${issue.severity} ${issue.message}`));
}

describe("content checked against the committed note", () => {
  it("is clean when nothing changed", async (t) => {
    const root = await committedVault(t);

    assert.deepEqual(messagesOf(await checkContent(root, { path: PATH, content: COMMITTED })), []);
  });

  it("reports only what the new content adds", async (t) => {
    const root = await committedVault(t);

    const messages = messagesOf(await checkContent(root, { path: PATH, content: note("See [[gone]] and [[missing]].") }));

    assert.equal(messages.length, 1);
    assert.match(messages[0], /^error .*missing/);
  });

  it("compares a renamed note with the file it came from", async (t) => {
    const root = await committedVault(t);

    const run = await checkContent(root, { path: "shop/shop-orders-new.md", previousPath: PATH, content: COMMITTED });

    assert.deepEqual(messagesOf(run), []);
  });

  it("refuses a path outside the vault", async (t) => {
    const root = await committedVault(t);

    for (const path of ["../outside.md", "shop/../../outside.md", "..\\outside.md", ""]) {
      assert.ok("problem" in (await checkContent(root, { path, content: "x" })), path);
    }

    assert.ok("problem" in (await checkContent(root, { path: PATH, previousPath: "../outside.md", content: "x" })));
  });
});
