import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { localItem, PowerLoomDb } from "@powerloom/db";
import { fakePowerLoom } from "../outputs/fakePowerLoom";
import { BASE_BRANCH_FIELD } from "../questions/baseBranchQuestion";
import { askBaseBranch, baseBranchQuestion } from "./askBaseBranch";

type ItemRow = typeof localItem.$inferSelect;

const TASK = { id: "DT-41239-001", pbiId: 41239, vault: "work", data: { runConfig: { approval: "auto" } } } as unknown as ItemRow;
const REASON = "PBI-41239 is a hot-fix, and no answered question names the branch it is built from.";

// The open base-branch questions the PBI already has.
function dbWith(open: { id: string }[]): PowerLoomDb {
  return { select: () => ({ from: () => ({ where: async () => open }) }) } as unknown as PowerLoomDb;
}

function sentItems(powerloom: ReturnType<typeof fakePowerLoom>): Record<string, any>[] {
  return powerloom.steps.flatMap((step) => step.outputs).flatMap((output) => (output.payload as { items?: Record<string, any>[] }).items ?? []);
}

describe("askBaseBranch", () => {
  it("creates the question under the task, blocking, with the base-branch form and no default, so Auto leaves it for a person", async () => {
    const powerloom = fakePowerLoom({ results: [{ ids: ["Q-41239-006"], created: [true] }] });

    const id = await askBaseBranch({ db: dbWith([]), powerloomUrl: "http://powerloom.test" }, TASK, 9, REASON, powerloom.fetcher);
    const [item] = sentItems(powerloom);

    assert.equal(id, "Q-41239-006");
    assert.deepEqual([item.kind, item.parentId, item.assignee], ["question", "DT-41239-001", "human"]);
    assert.deepEqual(item.data.form.fields.map((field: { id: string }) => field.id), [BASE_BRANCH_FIELD, "scriptFolder"]);
    assert.equal(item.data.blocking, true);
    assert.equal(item.autoAnswer, null);
  });

  it("creates no second question while one is open: a re-run waits for the one already asked", async () => {
    const powerloom = fakePowerLoom({ results: [{ ids: ["Q-41239-007"], created: [true] }] });

    const id = await askBaseBranch({ db: dbWith([{ id: "Q-41239-006" }]), powerloomUrl: "http://powerloom.test" }, TASK, 10, REASON, powerloom.fetcher);

    assert.equal(id, "Q-41239-006");
    assert.equal(powerloom.steps.length, 0);
  });

  it("names the PBI and says why in the question", () => {
    const question = baseBranchQuestion(TASK, REASON);

    assert.match(question.title, /PBI-41239 hot-fix/);
    assert.equal(question.reason, REASON);
    assert.equal(question.recommended, null);
  });
});

describe("the base-branch field", () => {
  it("has the id PowerLoom's WorkBases reads the answer by", () => {
    const workBases = readFileSync(new URL("../../../../src/PowerLoom.Domain/Pbis/WorkBases.cs", import.meta.url), "utf8");

    assert.match(workBases, new RegExp(`BaseBranchField = "${BASE_BRANCH_FIELD}";`));
  });
});
