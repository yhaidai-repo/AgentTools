import assert from "node:assert/strict";
import { test } from "node:test";
import { codexSkillNames } from "./codexSkillNames";
import { codexInstructions } from "./codexToolNames";

test("names GSD's slash commands and Skill calls as Codex skills", () => {
  assert.equal(codexSkillNames("Start with /gsd-new-project --auto @.planning/PBI.md, then (/gsd-plan-phase)."), "Start with $gsd-new-project --auto @.planning/PBI.md, then ($gsd-plan-phase).");
  assert.equal(codexSkillNames("Run Skill gsd-execute-phase for each phase."), "Run $gsd-execute-phase for each phase.");
  assert.equal(codexSkillNames("`/gsd-verify-work`"), "`$gsd-verify-work`");
});

test("leaves paths and other slash commands alone", () => {
  const text = "node .claude/gsd-core/bin/gsd-tools.cjs and /repo/gsd-core/x and ~/gsd-x and /gsd-core/bin and /compact";

  assert.equal(codexSkillNames(text), text);
});

test("tells a GSD run where its skills are and which tools to use; other runs get neither", () => {
  const plain = codexInstructions("Run /gsd-plan-phase", []);
  const gsd = codexInstructions("Run /gsd-plan-phase", [], { gsd: true });

  assert.equal(plain, "Run /gsd-plan-phase");
  assert.match(gsd, /^Run \$gsd-plan-phase\n\nGSD runs here as Codex skills\./);
  assert.match(gsd, /mention it and its instructions load/);
});
