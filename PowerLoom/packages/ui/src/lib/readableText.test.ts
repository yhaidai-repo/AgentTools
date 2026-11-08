import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { MentionHrefs } from "../models/MentionHrefs";
import { readableMarkdown } from "./readableText";

const hrefs: MentionHrefs = { pbi: (adoId) => `/pbis/${adoId}`, pbiResult: (adoId, kind) => `/results/${kind}/PBI-${adoId}` };

describe("readableMarkdown", () => {
  it("turns literal \\n into line breaks when the text has no real one", () => {
    assert.equal(readableMarkdown("Open the portal.\\n\\n- check A\\n- check B", hrefs), "Open the portal.\n\n- check A\n- check B");
  });

  it("leaves a literal \\n alone in text that has real line breaks (e.g. inside code)", () => {
    const text = "Run:\n\n```kql\nprint \"a\\nb\"\n```";

    assert.equal(readableMarkdown(text, hrefs), text);
  });

  it("links PBI mentions, but not inside code or an existing link", () => {
    assert.equal(readableMarkdown("Blocks PBI-30270 and `PBI-1` and [PBI-2](/pbis/2)", hrefs), "Blocks [PBI-30270](/pbis/30270) and `PBI-1` and [PBI-2](/pbis/2)");
  });

  it("links a versioned reference as a whole to the latest result of that kind", () => {
    assert.equal(readableMarkdown("Plan PBI-22884:plan has two plans; see PBI-22884.", hrefs), "Plan [PBI-22884:plan](/results/plan/PBI-22884) has two plans; see [PBI-22884](/pbis/22884).");
  });
});
