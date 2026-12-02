import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PlanMode } from "@powerloom/db";
import type { PlanningFolder } from "./models/PlanningFolder";
import { quickTaskFolder, readQuickPlan } from "./readQuickPlan";

const QUICK_TASK = ".planning/quick/260412-abc-fix-expiry";
const MODE: PlanMode = { level: "medium", reason: "Four files, one repo.", quickTask: QUICK_TASK };
const REPORTED = { summary: "Fixes the expiry check.", checker: { verdict: "passed" as const, issues: [] }, assumptions: ["Own assumption."], mode: MODE };

const PLAN = [
  "---",
  "phase: quick-260412-abc",
  "plan: 01",
  "type: execute",
  "wave: 1",
  "depends_on: []",
  "files_modified: [src/Orders/Expiry.cs]",
  "autonomous: true",
  "requirements: [ORD-01]",
  "must_haves:",
  "  truths:",
  "    - \"An order past its expiry is archived\"",
  "    - 'A fresh order is left alone'",
  "  artifacts:",
  "    - path: src/Orders/Expiry.cs",
  "      provides: the check",
  "  key_links: []",
  "---",
  "",
  "<objective>",
  "Archive orders past their expiry.",
  "",
  "Purpose: the nightly job skipped them.",
  "</objective>",
  "",
  "<tasks>",
  "",
  "<task type=\"auto\">",
  "  <name>Task 1: Fix the expiry comparison</name>",
  "  <files>src/Orders/Expiry.cs, src/Orders/ExpiryTests.cs</files>",
  "  <action>Compare with <= instead of <.</action>",
  "  <verify>dotnet test --filter Expiry</verify>",
  "  <done>Expired orders are archived.",
  "  Fresh ones stay.</done>",
  "</task>",
  "",
  "<task type=\"checkpoint:human-verify\" gate=\"blocking\">",
  "  <what-built>The job</what-built>",
  "</task>",
  "",
  "</tasks>",
  "",
  "## Flagged Assumptions (spec-less edge probes, unresolved)",
  "",
  "- **ORD-01:** assumes UTC expiry times.",
  "",
  "<verification>",
  "- [ ] `dotnet test` passes",
  "- [ ] No fresh order is archived",
  "</verification>",
].join("\n");

function folderWith(files: Record<string, string>): PlanningFolder {
  return {
    inspect: async () => { throw new Error("a quick plan is read without planning inspect"); },
    read: async (path) => files[path] ?? null,
  };
}

const FILES = { "quick/260412-abc-fix-expiry/260412-abc-PLAN.md": PLAN };

describe("readQuickPlan (KI-039)", () => {
  it("maps the quick PLAN.md to one plan of the phase quick, with its tasks, requirements and checks", async () => {
    const reading = await readQuickPlan(folderWith(FILES), REPORTED);

    assert.equal(reading.ok, true);
    const content = reading.ok ? reading.content : assert.fail();
    assert.deepEqual(content.plans, [{
      id: "260412-abc",
      phase: "quick",
      wave: 1,
      objective: "Archive orders past their expiry.",
      dependsOn: [],
      autonomous: true,
      requirements: ["ORD-01"],
      tasks: [{ name: "Task 1: Fix the expiry comparison", type: "auto", files: ["src/Orders/Expiry.cs", "src/Orders/ExpiryTests.cs"], done: "Expired orders are archived. Fresh ones stay.", status: "pending" }],
      tests: ["[ ] `dotnet test` passes", "[ ] No fresh order is archived", "An order past its expiry is archived", "A fresh order is left alone"],
    }]);
  });

  it("keeps the agent's summary, verdict and mode, adds the plan's flagged assumptions and leaves the phase registers empty", async () => {
    const reading = await readQuickPlan(folderWith(FILES), REPORTED);
    const content = reading.ok ? reading.content : assert.fail();

    assert.equal(content.summary, REPORTED.summary);
    assert.deepEqual(content.checker, REPORTED.checker);
    assert.deepEqual(content.mode, MODE);
    assert.deepEqual(content.assumptions, ["Own assumption.", "**ORD-01:** assumes UTC expiry times."]);
    assert.deepEqual([content.decisions, content.autoChoices, content.requirements, content.risks], [[], [], [], []]);
  });

  it("stores where it read the plan from as the inspect snapshot", async () => {
    const reading = await readQuickPlan(folderWith(FILES), REPORTED);

    assert.deepEqual(reading.ok && reading.inspect, { quickTask: QUICK_TASK, planFile: `${QUICK_TASK}/260412-abc-PLAN.md` });
  });

  it("finds a plan named after a shorter id than the folder's name, and one named after the whole folder", async () => {
    const whole = await readQuickPlan(folderWith({ "quick/260412-abc-fix-expiry/260412-abc-fix-expiry-PLAN.md": PLAN }), REPORTED);
    const shortest = await readQuickPlan(folderWith({ "quick/260412-abc-fix-expiry/260412-PLAN.md": PLAN }), REPORTED);

    assert.deepEqual(whole.ok && whole.content.plans.map((plan) => plan.id), ["260412-abc-fix-expiry"]);
    assert.deepEqual(shortest.ok && shortest.content.plans.map((plan) => plan.id), ["260412"]);
  });

  it("falls back to the tasks' verify steps when the plan has no <verification> and no truths, and defaults wave and autonomy", async () => {
    const plan = ["---", "type: execute", "---", "<tasks>", "<task type=\"auto\">", "<name>Task 1: A</name>", "<files>a.ts</files>", "<verify>npm test</verify>", "<done>Done.</done>", "</task>", "</tasks>"].join("\n");

    const reading = await readQuickPlan(folderWith({ "quick/260412-abc-fix-expiry/260412-abc-PLAN.md": plan }), REPORTED);
    const quick = reading.ok ? reading.content.plans[0] : assert.fail();

    assert.deepEqual([quick.tests, quick.wave, quick.autonomous, quick.objective], [["npm test"], 1, true, ""]);
  });

  it("marks a plan whose frontmatter says autonomous: false", async () => {
    const reading = await readQuickPlan(folderWith({ "quick/260412-abc-fix-expiry/260412-abc-PLAN.md": PLAN.replace("autonomous: true", "autonomous: false") }), REPORTED);

    assert.equal(reading.ok && reading.content.plans[0].autonomous, false);
  });

  it("refuses a folder without the PLAN.md, and a mode without a valid quick task", async () => {
    const empty = await readQuickPlan(folderWith({}), REPORTED);
    const none = await readQuickPlan(folderWith(FILES), { ...REPORTED, mode: { level: "trivial", reason: "One file." } });
    const outside = await readQuickPlan(folderWith(FILES), { ...REPORTED, mode: { ...MODE, quickTask: ".planning/phases/01-x" } });

    assert.deepEqual(empty, { ok: false, problem: `${QUICK_TASK} has no <id>-PLAN.md yet: write the quick plan there first` });
    assert.match((none as { problem: string }).problem, /names its quick task folder/);
    assert.match((outside as { problem: string }).problem, /names its quick task folder/);
  });
});

describe("quickTaskFolder (KI-039)", () => {
  it("accepts the folder with or without .planning/ and a trailing slash, and writes it with .planning/", () => {
    assert.equal(quickTaskFolder("quick/260412-abc-x"), ".planning/quick/260412-abc-x");
    assert.equal(quickTaskFolder(".planning/quick/260412-abc-x/"), ".planning/quick/260412-abc-x");
    assert.equal(quickTaskFolder(".planning\\quick\\260412-abc-x"), ".planning/quick/260412-abc-x");
  });

  it("refuses anything but one folder directly under quick/", () => {
    for (const value of ["", "quick", "quick/", "quick/..", "quick/../phases", "quick/a/b", ".planning/phases/01-x", "/etc/passwd", "../quick/a"]) {
      assert.equal(quickTaskFolder(value), null, value);
    }
  });
});
