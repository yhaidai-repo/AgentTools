import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SkillListRow } from "./models/SkillListRow";
import { skillAudienceOf } from "./skillAudience";
import { skillGroups } from "./skillGroups";

function row(name: string, audience: SkillListRow["audience"], category: string): SkillListRow {
  return { name, description: "", folder: "/skills", folderLabel: "PowerLoom", folderSource: "powerloom", category, audience, holders: [], loaders: [], loads: 0, lastLoadedAt: null, alwaysTokens: 0, onUseTokens: 0 };
}

describe("the Skills tab's groups", () => {
  it("takes a declared audience and calls anything else external", () => {
    assert.equal(skillAudienceOf("agent"), "agent");
    assert.equal(skillAudienceOf("powerloom"), "powerloom");
    assert.equal(skillAudienceOf(null), "external");
    assert.equal(skillAudienceOf("everyone"), "external");
  });

  it("lists agent playbooks, then PowerLoom tools, then external skills, leaving out an empty group", () => {
    const groups = skillGroups([row("tech-debt", "external", "engineering"), row("planning-checklist", "agent", "planning"), row("code-review", "agent", "review")]);

    assert.deepEqual(groups.map((group) => group.audience), ["agent", "external"]);
    assert.deepEqual(groups.map((group) => group.label), ["Agent playbooks", "External"]);
  });

  it("orders a group's skills by category, with uncategorised ones last, then by name", () => {
    const [group] = skillGroups([row("b-review", "agent", "review"), row("loose", "agent", "Other"), row("a-review", "agent", "review"), row("plan", "agent", "planning")]);

    assert.deepEqual(group.rows.map((skill) => skill.name), ["plan", "a-review", "b-review", "loose"]);
  });

  it("shows the category tag in every band except the agent playbooks", () => {
    const groups = skillGroups([row("a", "agent", "docs"), row("b", "powerloom", "tools"), row("c", "external", "engineering")]);

    assert.deepEqual(groups.map((group) => group.showsCategory), [false, true, true]);
  });
});
