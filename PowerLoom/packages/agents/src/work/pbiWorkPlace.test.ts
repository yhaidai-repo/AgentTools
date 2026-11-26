import assert from "node:assert/strict";
import { it } from "node:test";
import type { workItem } from "@powerloom/db";
import { fakePowerLoom } from "../outputs/fakePowerLoom";
import { pbiWorkPlace } from "./pbiWorkPlace";

type PbiRow = typeof workItem.$inferSelect;

const deps = { powerloomUrl: "http://powerloom.test" };
const pbi = (workBranch: string | null) => ({ adoId: 3, workBranch }) as unknown as PbiRow;

it("asks PowerLoom for the branch, with no run and no step, and answers the one stored on the repo's base", async () => {
  const powerloom = fakePowerLoom({ results: [{ branch: "feature/1-export-orders", base: null, baseQuestion: null, pullRequests: [] }] });

  assert.deepEqual(await pbiWorkPlace(deps, pbi(null), powerloom.fetcher), { branch: "feature/1-export-orders", base: null, baseQuestion: null, pullRequests: [] });
  assert.deepEqual(powerloom.steps, [{ runId: 0, rootRunId: null, stepKey: null, outputs: [{ kind: "work-branch", payload: { adoId: 3 } }] }]);
});

it("asks PowerLoom even when the loaded row has a branch, so a branch set since the row was read wins", async () => {
  const powerloom = fakePowerLoom({ results: [{ branch: "improvement/3-renamed" }] });

  assert.equal((await pbiWorkPlace(deps, pbi("feature/3-old-name"), powerloom.fetcher)).branch, "improvement/3-renamed");
  assert.equal(powerloom.steps.length, 1);
});

it("answers the base a hot-fix starts from, or the question a person has to answer first", async () => {
  const answered = fakePowerLoom({ results: [{ branch: "bugfix/3-fix", base: "Production/7.267", baseQuestion: null }] });
  const unanswered = fakePowerLoom({ results: [{ branch: "bugfix/3-fix", base: null, baseQuestion: "Ask which release branch." }] });

  assert.equal((await pbiWorkPlace(deps, pbi(null), answered.fetcher)).base, "Production/7.267");
  assert.equal((await pbiWorkPlace(deps, pbi(null), unanswered.fetcher)).baseQuestion, "Ask which release branch.");
});

it("answers the PBI's active pull requests with their repo and source branch", async () => {
  const pullRequests = [{ id: 6491, repoName: "PVS", branch: "feature/3-Fix" }];
  const powerloom = fakePowerLoom({ results: [{ branch: "feature/3-fix", base: null, baseQuestion: null, pullRequests }] });

  assert.deepEqual((await pbiWorkPlace(deps, pbi(null), powerloom.fetcher)).pullRequests, pullRequests);
});
