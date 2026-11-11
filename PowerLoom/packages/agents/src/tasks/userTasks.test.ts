import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { CHECK_EACH_CRITERION, acceptanceCriteriaBlock, pbiAcceptanceCriteria, userRequestBlock } from "./userTasks";

const userTask = { id: "RT-100-001", pbiId: 100, title: "Refine the export", body: "Focus on the CSV limits.", data: { createdBy: "user", doneWhen: "Old stored criteria" } } as never;
const taskWithoutPbi = { id: "RT-001", pbiId: null, title: "Refine the export", body: "Focus on the CSV limits.", data: { createdBy: "user" } } as never;
const agentTask = { id: "AT-100-001", pbiId: 100, title: "Nightly check", body: "Look around", data: { goal: "Look around", depth: 1 } } as never;

function dbWithPbi(rows: { acceptanceCriteriaMd: string | null }[]): PowerLoomDb {
  return { select: () => ({ from: () => ({ where: async () => rows }) }) } as unknown as PowerLoomDb;
}

describe("tasks the user created", () => {
  it("give the agent the description and the PBI's acceptance criteria, answered one by one", () => {
    const block = userRequestBlock(userTask, "Limits are listed");

    assert.match(block, /<user-request>\nTask RT-100-001: Refine the export\nFocus on the CSV limits\.\n<\/user-request>/);
    assert.match(block, /<acceptance-criteria>\nLimits are listed\n<\/acceptance-criteria>/);
    assert.doesNotMatch(block, /Old stored criteria/);
    assert.ok(block.endsWith(CHECK_EACH_CRITERION));
  });

  it("give no criteria block without a PBI or when its criteria are empty", () => {
    assert.equal(acceptanceCriteriaBlock(taskWithoutPbi, null), "");
    assert.equal(acceptanceCriteriaBlock(userTask, "  "), "");
    assert.equal(userRequestBlock(taskWithoutPbi, null), "<user-request>\nTask RT-001: Refine the export\nFocus on the CSV limits.\n</user-request>");
  });

  it("leave other tasks' messages as they were", () => {
    assert.equal(userRequestBlock(agentTask, "Limits are listed"), "");
    assert.equal(acceptanceCriteriaBlock(agentTask, "Limits are listed"), "");
  });
});

describe("pbiAcceptanceCriteria", () => {
  it("is the criteria of the task's PBI", async () => {
    assert.equal(await pbiAcceptanceCriteria(dbWithPbi([{ acceptanceCriteriaMd: "Limits are listed" }]), userTask), "Limits are listed");
  });

  it("is null for a task without a PBI, a PBI not found and a PBI without criteria", async () => {
    assert.equal(await pbiAcceptanceCriteria(dbWithPbi([{ acceptanceCriteriaMd: "Unread" }]), taskWithoutPbi), null);
    assert.equal(await pbiAcceptanceCriteria(dbWithPbi([]), userTask), null);
    assert.equal(await pbiAcceptanceCriteria(dbWithPbi([{ acceptanceCriteriaMd: null }]), userTask), null);
  });
});
