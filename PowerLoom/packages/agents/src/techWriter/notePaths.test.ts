import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { notePathProblem } from "./notePaths";

describe("notePathProblem", () => {
  it("lets the tech-writer write a note inside a project folder", () => {
    assert.equal(notePathProblem("shop/feature/orders.md"), null);
    assert.equal(notePathProblem("shop/shop-glossary.md"), null);
  });

  it("refuses a project's registers, facts included, however the path is written", () => {
    for (const path of ["shop/shop-facts.md", "shop/shop-known-issues.md", "shop/shop-open-questions.md", "shop\\shop-facts.md", "shop/./shop-facts.md", "shop/feature/../shop-facts.md"]) {
      assert.match(notePathProblem(path) ?? "", /is a register: records are added after the user's yes/, path);
    }
  });

  it("refuses a register in any case, for a vault on a case-insensitive disk", () => {
    for (const path of ["Shop/Shop-Facts.md", "SHOP/SHOP-FACTS.md", "shop/Shop-Known-Issues.md", "Shop/shop-open-questions.md"]) {
      assert.match(notePathProblem(path) ?? "", /is a register/, path);
    }
  });

  it("still refuses root files, drafts and paths outside the vault", () => {
    assert.match(notePathProblem("www-log.md") ?? "", /root file/);
    assert.match(notePathProblem("draft/shop-topic.md") ?? "", /draft\//);
    assert.match(notePathProblem("../shop/shop-facts.md") ?? "", /inside the docs vault/);
  });

  it("leaves a note that only looks like a register: feature-local files and other names", () => {
    assert.equal(notePathProblem("shop/feature/shop-facts.md"), null);
    assert.equal(notePathProblem("shop/other-facts.md"), null);
  });
});
