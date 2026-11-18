import assert from "node:assert/strict";
import { it } from "node:test";
import type { workItem } from "@powerloom/db";
import { fakePowerLoom } from "../outputs/fakePowerLoom";
import { pbiWorkBranch } from "./pbiWorkBranch";

type PbiRow = typeof workItem.$inferSelect;

const deps = { powerloomUrl: "http://powerloom.test" };
const pbi = (workBranch: string | null) => ({ adoId: 3, workBranch }) as unknown as PbiRow;

it("asks PowerLoom for the branch, with no run and no step, and answers the one stored", async () => {
  const powerloom = fakePowerLoom({ results: [{ branch: "feature/1-export-orders" }] });

  assert.equal(await pbiWorkBranch(deps, pbi(null), powerloom.fetcher), "feature/1-export-orders");
  assert.deepEqual(powerloom.steps, [{ runId: 0, rootRunId: null, stepKey: null, outputs: [{ kind: "work-branch", payload: { adoId: 3 } }] }]);
});

it("asks PowerLoom even when the loaded row has a branch, so a branch set since the row was read wins", async () => {
  const powerloom = fakePowerLoom({ results: [{ branch: "improvement/3-renamed" }] });

  assert.equal(await pbiWorkBranch(deps, pbi("feature/3-old-name"), powerloom.fetcher), "improvement/3-renamed");
  assert.equal(powerloom.steps.length, 1);
});
