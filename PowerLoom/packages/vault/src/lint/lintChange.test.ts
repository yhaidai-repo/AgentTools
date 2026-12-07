import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lintChange } from "./lintChange";
import { readLintRules } from "./readLintRules";
import { readVaultIndex } from "./readVaultIndex";
import { makeVault, note } from "./testVault";

describe("lintChange", () => {
  async function change(previous: string | null, content: string) {
    const root = await makeVault();

    return lintChange({ path: "shop/a.md", content, previous, rules: await readLintRules(root), index: await readVaultIndex(root) });
  }

  it("reports every violation of a new note", async () => {
    assert.deepEqual((await change(null, note("[[nowhere]]"))).map((issue) => issue.rule), ["link-broken"]);
  });

  it("drops what the previous version already had, wherever its line moved", async () => {
    assert.deepEqual(await change(note("[[nowhere]]"), note("A new line.\n\n[[nowhere]]")), []);
  });

  it("keeps what the edit added", async () => {
    const issues = await change(note("[[nowhere]]"), note("[[nowhere]] [[also-nowhere]]"));

    assert.deepEqual(issues.map((issue) => issue.message), ["[[also-nowhere]] names no note or folder"]);
  });

  it("does not report a long note again after it grew", async () => {
    const body = (lines: number) => Array.from({ length: lines }, () => "text").join("\n");

    assert.deepEqual(await change(note(body(90)), note(body(95))), []);
    assert.deepEqual((await change(note(body(10)), note(body(95)))).map((issue) => issue.rule), ["too-long"]);
  });
});
