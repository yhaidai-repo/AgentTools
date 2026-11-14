import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { FactDecision } from "./models/FactDecision";
import { applyFactDecisions } from "./commitVaultFacts";

type Sent = { url: string; body: unknown };
type Reply = { status: number; body: unknown } | "unreachable" | "not-json";

const decision = (id: string, action: FactDecision["action"], reasons: string, finding: FactDecision["finding"] = null): FactDecision =>
  ({ vault: "work", path: "shop/shop-facts.md", id, claim: `claim ${id}`, action, reasons, finding });

const FINDING = { impact: "Agents keep trusting a wrong format.", suggestedAction: "Correct the claim or retire the fact.", evidence: ["shop/Exporter.cs"] };
const CHANGED = { path: "shop/shop-facts.md", id: "FACT-001", status: "Current", recheckAfter: "2027-02-12" };
const original = { fetch: globalThis.fetch, warn: console.warn };
let warnings: string[];

beforeEach(() => {
  warnings = [];
  console.warn = (message: string) => { warnings.push(message); };
});

afterEach(() => {
  globalThis.fetch = original.fetch;
  console.warn = original.warn;
});

function answering(replies: Record<string, Reply>, sent: Sent[]): void {
  globalThis.fetch = (async (url: string, options: RequestInit) => {
    sent.push({ url, body: JSON.parse(options.body as string) });
    const reply = Object.entries(replies).find(([route]) => url.endsWith(route))![1];

    if (reply === "unreachable") {
      throw new TypeError("fetch failed");
    }

    return reply === "not-json" ? new Response("<html>", { status: 200 }) : new Response(JSON.stringify(reply.body), { status: reply.status });
  }) as unknown as typeof fetch;
}

describe("applyFactDecisions", () => {
  it("sends every decision to PowerLoom's API with the status the review read, and the stale one with its finding, the run and the task", async () => {
    const sent: Sent[] = [];

    answering({ "/facts/redate": { status: 200, body: CHANGED }, "/facts/stale": { status: 200, body: { ...CHANGED, id: "FACT-002", status: "Stale" } }, "/facts/unchecked": { status: 200, body: { path: "shop/shop-facts.md", id: "FACT-003" } } }, sent);

    const outputs = await applyFactDecisions("http://powerloom:8080", "TT-050", 12, [decision("FACT-001", "holds", "read OrderArchiver.Run"), decision("FACT-002", "stale", "the export writes UTF-16.", FINDING), decision("FACT-003", "unchecked", "the source repo is not available")]);

    assert.deepEqual(sent, [
      { url: "http://powerloom:8080/api/vaults/work/facts/redate", body: { path: "shop/shop-facts.md", id: "FACT-001", expectedStatus: "Current" } },
      { url: "http://powerloom:8080/api/vaults/work/facts/stale", body: { path: "shop/shop-facts.md", id: "FACT-002", reason: "the export writes UTF-16.", finding: FINDING, expectedStatus: "Current", runId: 12, taskId: "TT-050" } },
      { url: "http://powerloom:8080/api/vaults/work/facts/unchecked", body: { path: "shop/shop-facts.md", id: "FACT-003", reasons: "the source repo is not available", runId: 12 } },
    ]);
    assert.deepEqual(outputs, [
      "fact work/shop/shop-facts.md FACT-001 re-dated to 2027-02-12",
      "fact work/shop/shop-facts.md FACT-002 stale, finding raised",
      "fact work/shop/shop-facts.md FACT-003 not checked",
    ]);
  });

  it("skips a fact another run changed meanwhile (409), logs it and goes on with the next", async () => {
    answering({ "/facts/stale": { status: 409, body: { detail: "shop/shop-facts.md fact FACT-002 is Stale now, not Current: it changed since it was read." } }, "/facts/redate": { status: 200, body: CHANGED } }, []);

    const outputs = await applyFactDecisions("http://powerloom:8080", "TT-050", 12, [decision("FACT-002", "stale", "the export writes UTF-16.", FINDING), decision("FACT-001", "holds", "read OrderArchiver.Run")]);

    assert.deepEqual(outputs, ["fact work/shop/shop-facts.md FACT-002 skipped, changed meanwhile: shop/shop-facts.md fact FACT-002 is Stale now, not Current: it changed since it was read.", "fact work/shop/shop-facts.md FACT-001 re-dated to 2027-02-12"]);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /FACT-002 skipped, it changed meanwhile/);
  });

  it("reports another refusal as not changed", async () => {
    answering({ "/facts/redate": { status: 404, body: { detail: "shop/shop-facts.md has no current or stale fact FACT-001." } } }, []);

    const outputs = await applyFactDecisions("http://powerloom:8080", "TT-050", 12, [decision("FACT-001", "holds", "read it")]);

    assert.deepEqual(outputs, ["fact work/shop/shop-facts.md FACT-001 not changed: shop/shop-facts.md has no current or stale fact FACT-001."]);
    assert.deepEqual(warnings, []);
  });

  it("never throws when PowerLoom does not answer or answers with something that is not JSON: each fact is a line and the commit goes on", async () => {
    answering({ "/facts/redate": "unreachable", "/facts/stale": "not-json" }, []);

    const outputs = await applyFactDecisions("http://powerloom:8080", "TT-050", 12, [decision("FACT-001", "holds", "read it"), decision("FACT-002", "stale", "the export writes UTF-16.", FINDING)]);

    assert.equal(outputs.length, 2);
    assert.match(outputs[0], /FACT-001 not changed: PowerLoom gave no usable answer: fetch failed/);
    assert.match(outputs[1], /FACT-002 not changed: PowerLoom gave no usable answer/);
  });
});
