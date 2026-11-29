import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { estimateTokens, skillParts } from "./skillParts";

const SKILL = [
  "---",
  "name: reviews",
  "description: Use when reviewing a change.",
  "metadata:",
  "  category: review",
  "  audience: agent",
  "---",
  "",
  "# Reviews",
  "See [the rules](references/rules.md#naming) and [a script](<scripts/run all.py>).",
].join("\n");

function linksOf(body: string) {
  return skillParts(`---\nname: a\n---\n${body}`).links;
}

describe("skillParts", () => {
  it("splits the frontmatter from the body", () => {
    const parts = skillParts(SKILL);

    assert.deepEqual(parts.frontmatter, { from: 1, to: 7 });
    assert.deepEqual(parts.body, { from: 8, to: 10 });
    assert.equal(parts.bodyText.startsWith("\n# Reviews"), true);
    assert.equal(parts.isUnclosed, false);
  });

  it("reads the fields and the category", () => {
    const parts = skillParts(SKILL);

    assert.equal(parts.name, "reviews");
    assert.equal(parts.description, "Use when reviewing a change.");
    assert.equal(parts.category, "review");
    assert.equal(parts.audience, "agent");
    assert.equal(parts.replacedBy, null);
    assert.equal(parts.nameLine, 2);
    assert.equal(parts.descriptionLine, 3);
  });

  it("reads the same from Windows line ends", () => {
    const parts = skillParts(SKILL.replaceAll("\n", "\r\n"));

    assert.deepEqual(parts.frontmatter, { from: 1, to: 7 });
    assert.equal(parts.category, "review");
    assert.deepEqual(parts.links.map((link) => link.line), [10, 10]);
  });

  it("takes a text without frontmatter as body", () => {
    const parts = skillParts("# Just a heading");

    assert.equal(parts.frontmatter, null);
    assert.equal(parts.isUnclosed, false);
    assert.deepEqual(parts.body, { from: 1, to: 1 });
    assert.equal(parts.category, null);
  });

  it("reads the skill an old name hands over to", () => {
    const parts = skillParts("---\nname: old\nmetadata:\n  replaced-by: new\n---\n");

    assert.equal(parts.replacedBy, "new");
    assert.equal(parts.audience, null);
  });

  it("says when the frontmatter is never closed", () => {
    const parts = skillParts("---\nname: a\ntext");

    assert.equal(parts.frontmatter, null);
    assert.equal(parts.isUnclosed, true);
    assert.equal(parts.name, "");
  });

  it("says when the frontmatter isn't YAML", () => {
    const parts = skillParts("---\ndescription: Use when: always\n---\n");

    assert.equal(parts.isValidYaml, false);
    assert.equal(parts.description, "");
  });

  it("lists relative links with their line, place and file", () => {
    const [rules, script] = skillParts(SKILL).links;
    const line = SKILL.split("\n")[9];

    assert.equal(rules.line, 10);
    assert.equal(rules.target, "references/rules.md");
    assert.equal(rules.path, "references/rules.md");
    assert.equal(line.slice(rules.start, rules.end), "[the rules](references/rules.md#naming)");
    assert.equal(script.path, "scripts/run all.py");
  });

  it("leaves web, mail and in-page links out", () => {
    assert.deepEqual(linksOf("[a](https://example.com) [b](#part) [c](mailto:x@example.com) [d](//host/x)"), []);
  });

  it("resolves paths inside the folder and marks those that leave it", () => {
    const paths = linksOf("[a](./references/../guide.md) [b](../../CONNECTORS.md) [c](/etc/hosts) [d](my%20file.md)").map((link) => link.path);

    assert.deepEqual(paths, ["guide.md", null, null, "my file.md"]);
  });

  it("ignores links written as code", () => {
    const body = ["```md", "[a](a.md)", "```", "Write `[b](b.md)` or [`c.md`](c.md).", "~~~~", "~~~", "[d](d.md)", "~~~~", "[e](e.md)"].join("\n");

    assert.deepEqual(linksOf(body).map((link) => link.path), ["c.md", "e.md"]);
  });

  it("estimates tokens from characters, rounded up", () => {
    assert.equal(estimateTokens(0, 4), 0);
    assert.equal(estimateTokens(9, 4), 3);
  });
});
