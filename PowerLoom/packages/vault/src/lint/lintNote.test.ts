import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import type { LintRuleId } from "../models/LintRuleId";
import { draft, lintIn, makeVault, note } from "./testVault";

let root = "";

before(async () => {
  root = await makeVault({
    "shop/shop-index.md": note(),
    "shop/shop-known-issues.md": note("## KI-001 Slow orders\n## [RESOLVED] KI-002 Old one"),
    "shop/orders/shop-orders.md": note("[[order-returns]]\n## Returns and refunds\n## Totals: net", { state: "merged" }),
    "shop/orders/order-returns.md": note(),
    "shop/orders/old-flow.md": note("Old.", { superseded_by: "[\"[[new-flow]]\"]" }),
    "shop/assets/diagram.png": "png",
    ".handoff/plan.md": "scratch",
  });
});

async function rulesFor(path: string, content: string): Promise<LintRuleId[]> {
  return (await lintIn(root, path, content)).map((issue) => issue.rule);
}

describe("frontmatter rules", () => {
  it("accepts a complete note", async () => {
    assert.deepEqual(await lintIn(root, "shop/pricing/pricing.md", note()), []);
  });

  it("frontmatter-missing", async () => {
    assert.deepEqual(await rulesFor("shop/plain.md", "# Plain"), ["frontmatter-missing"]);
  });

  it("field-required, also for an empty value", async () => {
    assert.deepEqual(await rulesFor("shop/a.md", note("x", { status: undefined })), ["field-required"]);
    assert.deepEqual(await rulesFor("shop/a.md", note("x", { audience: "[]" })), ["field-required"]);
    assert.deepEqual(await rulesFor("shop/a.md", note("x", { audience: "\n  - dev\n  - agent" })), []);
  });

  it("requires state on hub and plan notes only", async () => {
    assert.deepEqual(await rulesFor("shop/pricing/shop-pricing.md", note()), ["field-required"]);
    assert.deepEqual(await rulesFor("shop/pricing/shop-pricing.md", note("x", { state: "planned" })), []);
    assert.deepEqual(await rulesFor("shop/a-plan.md", note("x", { type: "plan" })), ["field-required"]);
    assert.deepEqual(await rulesFor("shop/shop-pricing.md", note()), []);
    assert.deepEqual(await rulesFor("shop/pricing/other-pricing.md", note()), []);
  });

  it("field-enum, for each item of a list", async () => {
    assert.deepEqual(await rulesFor("shop/a.md", note("x", { status: "done" })), ["field-enum"]);
    assert.deepEqual(await rulesFor("shop/a.md", note("x", { status: "\"current\"  # checked" })), []);

    const listed = await lintIn(root, "shop/a.md", note("x", { type: "[tech, wrong, other]" }));

    assert.deepEqual(listed.map((issue) => issue.rule), ["field-enum", "field-enum"]);
  });

  it("draft-type-outside-draft", async () => {
    assert.deepEqual(await rulesFor("shop/a.md", note("x", { type: "draft", status: "draft" })), ["draft-type-outside-draft", "draft-type-outside-draft"]);
    assert.deepEqual(await rulesFor("draft/idea.md", draft()), []);
  });

  it("is not asked of the vault's root files", async () => {
    assert.deepEqual(await rulesFor("release-notes.md", "# Releases"), []);
    assert.deepEqual(await rulesFor("index.md", "[[nowhere]]"), ["link-broken"]);
  });

  it("skips scratch folders and other files", async () => {
    assert.deepEqual(await rulesFor(".handoff/next.md", "[[nowhere]]"), []);
    assert.deepEqual(await rulesFor("shop/data.json", "[[nowhere]]"), []);
  });

  it("never lints the instruction files, which quote the rules", async () => {
    assert.deepEqual(await rulesFor("AGENTS.md", "Bodies never say \"uncommitted\". [[nowhere]]"), []);
    assert.deepEqual(await rulesFor("POWERLOOM.md", "Settings at http://127.0.0.1:3130 and 10.1.2.3"), []);
  });
});

describe("draft rules", () => {
  it("draft-field-required", async () => {
    assert.deepEqual(await rulesFor("draft/idea.md", draft("x", { source: undefined })), ["draft-field-required"]);
  });

  it("draft-target-missing", async () => {
    assert.deepEqual(await rulesFor("draft/idea.md", draft("x", { target: "shop/orders/" })), []);
    assert.deepEqual(await rulesFor("draft/idea.md", draft("x", { target: "\"[[orders]]\"" })), []);
    assert.deepEqual(await rulesFor("draft/idea.md", draft("x", { target: "shop/billing" })), ["draft-target-missing"]);
    assert.deepEqual(await rulesFor("draft/idea.md", draft("x", { target: "\"[[nowhere]]\"" })), ["draft-target-missing", "link-broken"]);
  });
});

describe("links", () => {
  it("accepts notes, folders, attachments, headings and links in code", async () => {
    const body = [
      "[[order-returns]] [[shop/orders/order-returns.md|returns]] [[orders]] ![[diagram.png]]",
      "[[shop-orders#returns and refunds]] [[shop-orders#Totals net]] [[shop-orders#^block1]]",
      "| a | [[order-returns\\|returns]] |",
      "`[[nowhere]]`",
      "```",
      "[[nowhere]]",
      "```",
    ].join("\n");

    assert.deepEqual(await lintIn(root, "shop/a.md", note(body)), []);
  });

  it("link-broken for a missing note or heading", async () => {
    const issues = await lintIn(root, "shop/a.md", note("[[nowhere]]\n[[shop-orders#Shipping]]", { related: "[\"[[gone]]\"]" }));

    assert.deepEqual(issues.map((issue) => issue.rule), ["link-broken", "link-broken", "link-broken"]);
    assert.deepEqual(issues.map((issue) => issue.message.split(" names")[0]), ["[[gone]]", "[[nowhere]]", "[[shop-orders#Shipping]]"]);
  });

  it("takes a record id as the heading of an open record only", async () => {
    assert.deepEqual(await rulesFor("shop/a.md", note("[[shop-known-issues#KI-001]]")), []);
    assert.deepEqual(await rulesFor("shop/a.md", note("[[shop-known-issues#KI-002]]")), ["link-broken"]);
  });

  it("resolves a note's link to its own new heading", async () => {
    assert.deepEqual(await lintIn(root, "shop/fresh.md", note("[[fresh#Here]]\n## Here")), []);
  });

  it("name-duplicate", async () => {
    assert.deepEqual(await rulesFor("shop/pricing/Order-Returns.md", note()), ["name-duplicate"]);
    assert.deepEqual(await rulesFor("shop/orders/order-returns.md", note()), []);
  });
});

describe("warnings", () => {
  const long = Array.from({ length: 90 }, (_, index) => `line of text ${index}`).join("\n");

  it("too-long, except registers, logs and their folders", async () => {
    assert.deepEqual(await rulesFor("shop/a.md", note(long)), ["too-long"]);
    assert.deepEqual(await rulesFor("shop/a.md", note("short")), []);
    assert.deepEqual(await rulesFor("shop/shop-glossary.md", note(long)), []);
    assert.deepEqual(await rulesFor("code-rules/shop.md", note(long)), []);
    assert.deepEqual(await rulesFor("shop/a.md", note(long, { type: "log" })), []);
  });

  it("line-citation", async () => {
    assert.deepEqual(await rulesFor("shop/a.md", note("See `OrderService.cs:123`.")), ["line-citation"]);
    assert.deepEqual(await rulesFor("shop/a.md", note("orders.ts, line 40")), ["line-citation"]);
    assert.deepEqual(await rulesFor("shop/a.md", note("`OrderService.Refund`, localhost:3000, line 4 of the form")), []);
  });

  it("sensitive", async () => {
    const body = "host 10.1.2.3\n```\nid 0f8fad5b-d9cb-469f-a165-70867728950e\n```\nC:\\Users\\someone\\x";

    assert.deepEqual(await rulesFor("shop/a.md", note(body)), ["sensitive", "sensitive", "sensitive"]);
    assert.deepEqual(await rulesFor("shop/a.md", note("version 1.2.3, build 10.1.2.3.4")), []);
  });

  it("does not take this PC's loopback or any-address for a host", async () => {
    assert.deepEqual(await rulesFor("shop/a.md", note("open http://127.0.0.1:3130, listen on 0.0.0.0:80")), []);
    assert.deepEqual(await rulesFor("shop/a.md", note("server 0.0.0.1")), ["sensitive"]);
  });

  it("build-state-prose outside draft/", async () => {
    assert.deepEqual(await rulesFor("shop/a.md", note("The change is uncommitted, on branch x.")), ["build-state-prose", "build-state-prose"]);
    assert.deepEqual(await rulesFor("shop/a.md", note("Merged.", { branch: "not merged" })), []);
    assert.deepEqual(await rulesFor("draft/idea.md", draft("not merged")), []);
  });

  it("hub-link-missing", async () => {
    assert.deepEqual(await rulesFor("shop/orders/new-note.md", note()), ["hub-link-missing"]);
    assert.deepEqual(await rulesFor("shop/orders/order-returns.md", note()), []);
    assert.deepEqual(await rulesFor("shop/billing/new-note.md", note()), []);
  });

  it("supersede-one-way", async () => {
    assert.deepEqual(await rulesFor("shop/new-flow.md", note("x", { supersedes: "[\"[[old-flow]]\"]" })), []);
    assert.deepEqual(await rulesFor("shop/newer-flow.md", note("x", { supersedes: "[\"[[old-flow]]\"]" })), ["supersede-one-way"]);
  });

  it("is severity warning, and every refusal an error", async () => {
    const issues = await lintIn(root, "shop/a.md", note("[[nowhere]] 10.1.2.3"));

    assert.deepEqual(issues.map((issue) => issue.severity), ["error", "warning"]);
  });
});
