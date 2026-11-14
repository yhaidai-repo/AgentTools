import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { VaultIndex } from "@powerloom/vault";
import type { ToolDefinition } from "@agenttools/runtime";
import { plannedChanges } from "./reviewChanges";
import type { VaultReviewDraft } from "./models/VaultReviewDraft";
import type { ReviewScope } from "./ReviewScope";
import { createVaultReviewActionTools } from "./vaultReviewActionTools";

const FACTS = "# Facts\n\n## FACT-001 Orders follow [[old-orders]]\n> **Current** · Created 2026-09-01 · Updated 2026-09-01 · Re-check after 2026-11-30\n\n**Checked in**: [[old-orders]]\n";
const ISSUES = "# Known issues\n\n## KI-001 Wrong total, see [[old-orders]]\n> **Open** · Created 2026-10-01 · Updated 2026-10-01\n";

const note = (path: string, content: string) => ({ path, name: path.split("/").pop()!.replace(/\.md$/, ""), title: path, mtime: new Date("2026-11-01"), content });
const LIMITS = { maxNotesPerRun: 5, maxLinkFixesPerRun: 5, maxRecordsPerRun: 5, maxFactsPerRun: 5 };

function reviewOf(): { tool: (name: string) => ToolDefinition<any>; draft: VaultReviewDraft; index: VaultIndex } {
  const index = new VaultIndex("work", [note("shop/shop-facts.md", FACTS), note("shop/shop-known-issues.md", ISSUES), note("shop/feature/old-orders.md", "# Old"), note("shop/feature/orders.md", "# Orders")], [], []);
  const scope = { vaults: ["work"], hasVault: () => true, index: async () => index } as unknown as ReviewScope;
  const draft: VaultReviewDraft = { decisions: [], linkFixes: [], records: [], facts: [], findings: [], summary: null };
  const tools = createVaultReviewActionTools(scope, draft, LIMITS);

  return { tool: (name) => tools.find((candidate) => candidate.name === name)!, draft, index };
}

describe("the vault review and a facts register", () => {
  it("cannot fix a link in a fact: its claim and its Checked in line are the user's confirmed text", async () => {
    const { tool, draft } = reviewOf();

    const refused = await tool("fix_link").handler({ vault: "work", path: "shop/shop-facts.md", target: "old-orders", to: "orders", reason: "dead link" });

    assert.equal(refused.isError, true);
    assert.match(refused.text, /a facts register; its links aren't the review's to change/);
    assert.deepEqual(draft.linkFixes, []);
  });

  it("still fixes a link in another register", async () => {
    const { tool, draft } = reviewOf();

    const staged = await tool("fix_link").handler({ vault: "work", path: "shop/shop-known-issues.md", target: "old-orders", to: "orders", reason: "dead link" });

    assert.equal(staged.isError, undefined);
    assert.equal(draft.linkFixes.length, 1);
  });

  it("cannot request an actualization of a register, and no path in another case reaches it", async () => {
    const { tool, draft } = reviewOf();

    const refused = await tool("request_actualization").handler({ vault: "work", path: "shop/shop-facts.md", reasons: "drifted", suspectFacts: [] });
    const otherCase = await tool("request_actualization").handler({ vault: "work", path: "Shop/Shop-Facts.md", reasons: "drifted", suspectFacts: [] });

    assert.deepEqual([refused.isError, otherCase.isError], [true, true]);
    assert.match(refused.text, /protected/);
    assert.deepEqual(draft.decisions, []);
  });

  it("plans no edit to the facts register whatever the run staged", async () => {
    const { tool, draft, index } = reviewOf();

    await tool("fix_link").handler({ vault: "work", path: "shop/shop-facts.md", target: "old-orders", to: "orders", reason: "dead link" });
    await tool("fix_link").handler({ vault: "work", path: "shop/shop-known-issues.md", target: "old-orders", to: "orders", reason: "dead link" });

    assert.deepEqual([...plannedChanges(index, draft).edits.keys()], ["shop/shop-known-issues.md"]);
  });
});
