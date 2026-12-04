import assert from "node:assert/strict";
import { it } from "node:test";
import type { TestSuiteFormValues } from "@powerloom/core";
import { suiteStartOf, withoutSuiteBlock } from "./suiteStart";

const block = "\x60\x60\x60test-suite\n" + JSON.stringify({ mode: "build", repo: "R", features: ["login"], notes: ["a.md", "b.md"], build: "abc" }) + "\n\x60\x60\x60";

it("starts from what a refused form had typed", () => {
  const typed: TestSuiteFormValues = { mode: "regression", repo: "R", features: [], notes: "", build: "" };

  assert.equal(suiteStartOf({ suite: typed, description: block }), typed);
});

it("starts from a saved description's block, with the notes one per line, else with none", () => {
  assert.deepEqual(suiteStartOf({ description: `Replay.\n\n${block}` }), { mode: "build", repo: "R", features: ["login"], notes: "a.md\nb.md", build: "abc" });
  assert.deepEqual(suiteStartOf({ description: "Replay." }), { mode: "", repo: "", features: [], notes: "", build: "" });
});

it("takes the block out of the description box", () => {
  assert.equal(withoutSuiteBlock(`Replay.\n\n${block}`), "Replay.");
});
