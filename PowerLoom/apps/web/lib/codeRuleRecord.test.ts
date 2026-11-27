import assert from "node:assert/strict";
import { it } from "node:test";
import { createdOf, quoteOf, sourcesOf, statusLabelOf, whyOf } from "./codeRuleRecord";

const ACTIVE = ["### RV-007 Filter in the query", "> **Active** · lesson · Created: 2026-11-14", "- Applies to: Repositories", "- Why: loading rows is slow", "- Source: PR 12; ADO thread 3 by Dana ; ", "- Quote: use the query"].join("\n");

it("reads why, sources, quote and the created date from the record", () => {
  assert.equal(whyOf(ACTIVE), "loading rows is slow");
  assert.deepEqual(sourcesOf(ACTIVE), ["PR 12", "ADO thread 3 by Dana"]);
  assert.equal(quoteOf(ACTIVE), "use the query");
  assert.equal(createdOf(ACTIVE), "2026-11-14");
});

it("gives empty values for a record without those lines", () => {
  const bare = "### RV-001 Bare\n> **Active**";

  assert.equal(whyOf(bare), "");
  assert.deepEqual(sourcesOf(bare), []);
  assert.equal(quoteOf(bare), "");
  assert.equal(createdOf(bare), null);
});

it("labels a rule in use, a resolved one, a replaced one and another status word", () => {
  assert.equal(statusLabelOf(ACTIVE, true), "In use");
  assert.equal(statusLabelOf("### [RESOLVED] RV-002 Old\n> **Active** · lesson", false), "No longer needed");
  assert.equal(statusLabelOf("### RV-003 Old\n> **Retired** · lesson · Created: 2026-11-14 · replaced by GR-003 (2026-11-20)", false), "Replaced by GR-003");
  assert.equal(statusLabelOf("### RV-004 Old\n> **Paused** · lesson", false), "Paused");
  assert.equal(statusLabelOf("### [RESOLVED] RV-005 Old\n> **Retired** · lesson · replaced by GR-004 (2026-11-20)", false), "Replaced by GR-004");
});
