import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { localItem } from "@powerloom/db";
import { fakePowerLoom } from "../outputs/fakePowerLoom";
import { missingQueryProblem } from "../humanTasks/humanTaskTool";
import { MissingGitIdentityError } from "./MissingGitIdentityError";
import { askUserForGitIdentity, gitIdentityTask } from "./askUserForGitIdentity";
import { isMissingGitIdentity } from "./gitIdentityProblem";

describe("a run with no git identity", () => {
  it("is recognised from the error text a failed run carries, whatever phase it failed in", () => {
    const error = new MissingGitIdentityError("app");

    assert.equal(isMissingGitIdentity(`session: ${error.message}`), true);
    assert.equal(isMissingGitIdentity("session: fetch failed"), false);
    assert.equal(isMissingGitIdentity(null), false);
  });

  it("tells the user where to set the identity, and names the repo", () => {
    assert.match(new MissingGitIdentityError("app").message, /for app: set user\.name and user\.email .*global git config/);
  });

  it("gives the user one task that needs no query to run, naming the blocked task", () => {
    const task = gitIdentityTask("AT-1-001", "no git identity for app");

    assert.equal(missingQueryProblem(task.steps), null);
    assert.match(task.why, /AT-1-001 is blocked/);
    assert.match(task.steps[0].action, /user\.name and user\.email/);
    assert.ok(task.why.length <= 300);
  });

  it("gives a task without a PBI no human task: its blocked reason says it", async () => {
    const withoutPbi = { id: "AT-9", pbiId: null } as typeof localItem.$inferSelect;
    const { steps, fetcher } = fakePowerLoom();

    assert.equal(await askUserForGitIdentity("http://powerloom.test", withoutPbi, "no git identity for app", 5, fetcher), null);
    assert.deepEqual(steps, []);
  });

  it("posts one human task under the blocked task, kept once per PBI by its key", async () => {
    const task = { id: "AT-1-001", pbiId: 1 } as typeof localItem.$inferSelect;
    const { steps, fetcher } = fakePowerLoom({ results: [{ ids: ["HT-1-002"], created: [true] }] });

    const id = await askUserForGitIdentity("http://powerloom.test", task, "no git identity for app", 5, fetcher);
    const [item] = (steps[0].outputs[0].payload as { items: { prefix: string; pbiId: number; parentId: string; uniqueKey: boolean; data: { key: string } }[] }).items;

    assert.equal(id, "HT-1-002");
    assert.deepEqual([steps[0].runId, steps[0].stepKey, item.prefix, item.pbiId, item.parentId, item.uniqueKey, item.data.key], [5, "git-identity", "HT", 1, "AT-1-001", true, "git-identity"]);
  });
});
