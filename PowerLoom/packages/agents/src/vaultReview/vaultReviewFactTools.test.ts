import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ProjectRegisterRecord } from "@powerloom/core";
import type { ToolDefinition } from "@agenttools/runtime";
import type { VaultReviewDraft } from "./models/VaultReviewDraft";
import type { ReviewScope } from "./ReviewScope";
import { createVaultReviewFactTools } from "./vaultReviewFactTools";

const PATH = "shop/shop-facts.md";
const fact = (id: string, claim: string, recheckAfter: string): ProjectRegisterRecord =>
  ({ project: "shop", path: PATH, id, title: claim, status: "Current", resolved: false, created: "2026-05-01", updated: "2026-05-01", recheckAfter, checkedIn: "OrderArchiver.Run" });

function reviewOf(maxFactsPerRun: number, totalDue = 3): { tool: (name: string) => ToolDefinition<any>; draft: VaultReviewDraft } {
  const facts = [fact("FACT-001", "Orders are archived after 30 days", "2026-08-01"), fact("FACT-002", "Prices include tax", "2026-09-01")];
  const scope = { vaults: ["work"], hasVault: (vault: string) => vault === "work", dueFacts: async () => ({ facts, totalDue }) } as unknown as ReviewScope;
  const draft: VaultReviewDraft = { decisions: [], linkFixes: [], records: [], facts: [], findings: [], summary: null };
  const tools = createVaultReviewFactTools(scope, draft, { maxNotesPerRun: 5, maxLinkFixesPerRun: 5, maxRecordsPerRun: 5, maxFactsPerRun });

  return { tool: (name) => tools.find((candidate) => candidate.name === name)!, draft };
}

const STALE = { vault: "work", path: PATH, id: "FACT-002", reason: "the export now writes UTF-16", impact: "Agents keep trusting a wrong format.", suggested_action: "Correct the claim or retire the fact.", evidence: ["shop/Exporter.cs"] };

describe("the vault review's fact tools", () => {
  it("lists the due facts with their place and date, and says how many wait for the next run", async () => {
    const { tool } = reviewOf(2);

    const listed = await tool("list_due_facts").handler({ vault: "work" });

    assert.equal(listed.text, [
      `- ${PATH} FACT-001: Orders are archived after 30 days · checked in: OrderArchiver.Run · due 2026-08-01`,
      `- ${PATH} FACT-002: Prices include tax · checked in: OrderArchiver.Run · due 2026-09-01`,
      "1 more due: they wait for the next run.",
    ].join("\n"));
  });

  it("stages a fact that holds, and the second call for the same fact replaces the first", async () => {
    const { tool, draft } = reviewOf(5);

    await tool("fact_holds").handler({ vault: "work", path: PATH, id: "FACT-001", checked: "read OrderArchiver.Run" });
    await tool("fact_unchecked").handler({ vault: "work", path: PATH, id: "FACT-001", reasons: "the repo is not available" });

    assert.deepEqual(draft.facts.map((decision) => [decision.id, decision.action]), [["FACT-001", "unchecked"]]);
  });

  it("stages a stale fact with the finding's parts and leaves the register, the finding's text and its link to the fact to PowerLoom", async () => {
    const { tool, draft } = reviewOf(5);

    const staged = await tool("fact_stale").handler(STALE);

    assert.equal(staged.isError, undefined);
    assert.deepEqual(draft.facts[0], {
      vault: "work", path: PATH, id: "FACT-002", claim: "Prices include tax", action: "stale", reasons: "the export now writes UTF-16",
      finding: { impact: STALE.impact, suggestedAction: STALE.suggested_action, evidence: ["shop/Exporter.cs"] },
    });
  });

  it("refuses a stale fact whose finding is over the limits, naming the part to shorten", async () => {
    const { tool, draft } = reviewOf(5);

    const refused = await tool("fact_stale").handler({ ...STALE, impact: "x".repeat(400) });

    assert.equal(refused.isError, true);
    assert.match(refused.text, /shorten and call again/);
    assert.match(refused.text, /impact/);
    assert.deepEqual(draft.facts, []);
  });

  it("refuses a fact that is not due, and one past the run's cap, but still replaces one already staged", async () => {
    const { tool, draft } = reviewOf(1);

    const notDue = await tool("fact_holds").handler({ vault: "work", path: PATH, id: "FACT-009", checked: "read it" });
    await tool("fact_holds").handler({ vault: "work", path: PATH, id: "FACT-001", checked: "read OrderArchiver.Run" });
    const overCap = await tool("fact_holds").handler({ vault: "work", path: PATH, id: "FACT-002", checked: "read the pricing" });
    const replaced = await tool("fact_unchecked").handler({ vault: "work", path: PATH, id: "FACT-001", reasons: "no repo" });

    assert.deepEqual([notDue.isError, overCap.isError, replaced.isError], [true, true, undefined]);
    assert.match(notDue.text, /has no due fact FACT-009/);
    assert.match(overCap.text, /cap of 1 facts is reached/);
    assert.deepEqual(draft.facts.map((decision) => [decision.id, decision.action]), [["FACT-001", "unchecked"]]);
  });

  it("allows at most seven evidence entries, since the fact's own reference makes the eighth", () => {
    const { tool } = reviewOf(5);
    const shape = tool("fact_stale").input as Record<string, { safeParse(value: unknown): { success: boolean } }>;

    assert.deepEqual([shape.evidence.safeParse(Array(7).fill("a")).success, shape.evidence.safeParse(Array(8).fill("a")).success], [true, false]);
  });

  it("refuses a vault the run does not review", async () => {
    const { tool } = reviewOf(5);

    const refused = await tool("fact_holds").handler({ vault: "other", path: PATH, id: "FACT-001", checked: "read it" });

    assert.equal(refused.isError, true);
    assert.match(refused.text, /Unknown vault "other"/);
  });
});
