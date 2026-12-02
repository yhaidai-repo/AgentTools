import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PhasePlan, PlanMode } from "@powerloom/db";
import type { BuildPlace } from "./models/BuildPlace";
import type { BuildSource } from "./models/BuildSource";
import { readBuild } from "./readBuild";

const MODE: PlanMode = { level: "medium", reason: "3 files, 2 acceptance criteria", quickTask: "quick/260808-abc-csv-header" };
const TASKS = [
  { name: "Add the header row", type: "auto", files: ["src/toCsv.ts"], done: "header written", status: "pending" },
  { name: "Cover it", type: "auto", files: ["src/toCsv.test.ts", "src/format.ts"], done: "test passes", status: "pending" },
];
const PLANNED: PhasePlan = { id: "260808-abc", phase: "quick", wave: 1, objective: "Write a header row in toCsv.", dependsOn: [], autonomous: true, requirements: [], tasks: TASKS, tests: [] };
const PLACE: BuildPlace = {
  repo: "shop", branch: "powerloom/pbi-7", baseBranch: "main", worktree: "/w", planVersion: 2, commands: { build: null, test: "npm test" },
  plan: { mode: MODE, plans: [PLANNED] },
};
const REPORTED = { summary: "toCsv writes a header row.", prTitle: "Header row in toCsv", verdict: "quick passed", checkpoints: [] };

const SUMMARY = [
  "---", "quick_id: 260808-abc", "status: complete", "---", "", "# Quick Task 260808-abc Summary", "", "**toCsv writes a header row first**", "",
  "## Deviations from Plan", "", "### Auto-fixed Issues", "", "**1. [Rule 3 - Blocking] format.ts exported the wrong helper**", "- **Fix:** export formatCell", "",
].join("\n");

const VERIFICATION = [
  "---", "phase: quick", "status: passed", "score: 2/2 must-haves verified", "---", "", "### Observable Truths", "",
  "| # | Truth | Status | Evidence |", "|---|-------|--------|----------|", "| 1 | The header row comes first | ✓ VERIFIED | toCsv.test.ts |", "",
].join("\n");

const FILES: Record<string, string> = {
  "quick/260808-abc-csv-header/260808-abc-SUMMARY.md": SUMMARY,
  "quick/260808-abc-csv-header/260808-abc-VERIFICATION.md": VERIFICATION,
};

function source(files: Record<string, string> = FILES, inspected: string[] = []): BuildSource {
  return {
    planning: { inspect: async () => { inspected.push("inspect"); return {}; }, read: async (path) => files[path] ?? null },
    commits: async () => [{ sha: "a1", message: "fix(quick-260808-abc): header row" }],
    head: async () => "a1",
    agentFilesAdded: async () => [],
  };
}

async function content(files: Record<string, string> = FILES, place: BuildPlace = PLACE) {
  const reading = await readBuild(source(files), place, REPORTED);

  return reading.ok ? reading.content : assert.fail(`not read: ${reading.problem}`);
}

describe("readBuild of a medium plan (readQuickBuild)", () => {
  it("reads the one plan from the quick task's SUMMARY, done on status complete", async () => {
    const built = await content();

    assert.deepEqual(built.plans, [{
      id: "260808-abc", phase: "quick", wave: 1, objective: "Write a header row in toCsv.", status: "done", tasksDone: 2, tasksTotal: 2,
      changedFiles: ["src/toCsv.ts", "src/toCsv.test.ts", "src/format.ts"], oneLiner: "toCsv writes a header row first",
    }]);
    assert.deepEqual(built.deviations, [{ plan: "260808-abc", text: "[Rule 3 - Blocking] format.ts exported the wrong helper" }]);
    assert.deepEqual(built.mode, MODE);
    assert.equal(built.handOver.state, "ready");
    assert.deepEqual(built.commits.map((commit) => commit.sha), ["a1"]);
  });

  it("reads the verifier's VERIFICATION as phase quick", async () => {
    const built = await content();

    assert.deepEqual(built.verification, [{ phase: "quick", status: "passed", score: "2/2 must-haves verified", truths: [{ truth: "The header row comes first", status: "✓ VERIFIED", evidence: "toCsv.test.ts" }] }]);
    assert.deepEqual(built.uat, []);
  });

  it("never asks GSD's planning inspect, and stores a phaseless snapshot", async () => {
    const inspected: string[] = [];
    const reading = await readBuild(source(FILES, inspected), PLACE, REPORTED);

    assert.deepEqual(inspected, []);
    assert.deepEqual(reading.ok ? reading.inspect : null, { schema_version: 1, phases: [] });
  });

  it("leaves the plan pending without a SUMMARY, partial when it isn't complete, and a gap without a verification", async () => {
    const none = await content({});
    const stopped = await content({ "quick/260808-abc-csv-header/260808-abc-SUMMARY.md": SUMMARY.replace("status: complete", "status: in_progress") });

    assert.deepEqual([none.plans[0].status, none.plans[0].tasksDone, none.verification[0].status, none.handOver.state], ["pending", 0, "missing", "gaps"]);
    assert.deepEqual([stopped.plans[0].status, stopped.plans[0].tasksDone, stopped.handOver.state], ["partial", 0, "gaps"]);
  });

  it("hands over with gaps when the verifier found gaps and for a person when it needs one", async () => {
    const gaps = await content({ ...FILES, "quick/260808-abc-csv-header/260808-abc-VERIFICATION.md": VERIFICATION.replace("passed", "gaps_found") });
    const human = await content({ ...FILES, "quick/260808-abc-csv-header/260808-abc-VERIFICATION.md": VERIFICATION.replace("passed", "human_needed") });

    assert.deepEqual([gaps.handOver.state, human.handOver.state], ["gaps", "needs-person"]);
  });

  it("finds the task's folder with a .planning/ prefix, backslashes and a trailing slash", async () => {
    const places = [".planning/quick/260808-abc-csv-header/", "quick\\260808-abc-csv-header", "quick/260808-abc"].map((quickTask) => ({ ...PLACE, plan: { mode: { ...MODE, quickTask }, plans: [PLANNED] } }));
    const built = await Promise.all(places.slice(0, 2).map((place) => content(FILES, place)));
    const bare = await content({ "quick/260808-abc/260808-abc-SUMMARY.md": SUMMARY }, places[2]);

    assert.deepEqual([...built, bare].map((one) => one.plans[0].status), ["done", "done", "done"]);
  });

  it("refuses a medium plan that names no quick task folder", async () => {
    const unnamed = await readBuild(source(), { ...PLACE, plan: { mode: { level: "medium", reason: "r" }, plans: [PLANNED] } }, REPORTED);
    const odd = await readBuild(source(), { ...PLACE, plan: { mode: { ...MODE, quickTask: "phases/01-archive" }, plans: [PLANNED] } }, REPORTED);

    assert.equal(unnamed.ok, false);
    assert.equal(odd.ok, false);
    assert.match(unnamed.ok ? "" : unnamed.problem, /names no quick task folder/);
  });
});
