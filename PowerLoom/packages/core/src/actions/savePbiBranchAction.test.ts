import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ActionContext } from "../models/ActionContext";
import { runAction } from "./runAction";
import { savePbiBranchAction } from "./savePbiBranchAction";

function recording(sent: string[], refusal: string | null = null): ActionContext {
  const savePbiWorkBranch = async (adoId: number, branch: string, base: string | null) => {
    sent.push(base === null ? branch : `${branch} from ${base}`);

    return refusal ? { ok: false, error: refusal } : { ok: true, value: { adoId, branch, previousBranch: null, movedChildren: [], base } };
  };

  return { actor: "human", db: null, powerloom: { savePbiWorkBranch } } as unknown as ActionContext;
}

describe("pbi_saveBranch", () => {
  it("sends the branch name the user gave, trimmed", async () => {
    const sent: string[] = [];

    const saved = await runAction(savePbiBranchAction, recording(sent), { adoId: 12345, branch: "  feature/12345-short-title " });

    assert.deepEqual(sent, ["feature/12345-short-title"]);
    assert.equal(saved.ok, true);
  });

  it("sends the base the user gave, an empty one to clear it, and none to keep it", async () => {
    const sent: string[] = [];

    await runAction(savePbiBranchAction, recording(sent), { adoId: 12345, branch: "bugfix/12345-x", base: " Production/7.267 " });
    await runAction(savePbiBranchAction, recording(sent), { adoId: 12345, branch: "bugfix/12345-x", base: "" });

    assert.deepEqual(sent, ["bugfix/12345-x from Production/7.267", "bugfix/12345-x from "]);
  });

  it("refuses an empty name without calling PowerLoom and passes PowerLoom's refusal on", async () => {
    const sent: string[] = [];

    const empty = await runAction(savePbiBranchAction, recording(sent), { adoId: 1, branch: "  " });
    const refused = await runAction(savePbiBranchAction, recording([], "Run 7 is still working on PBI-1"), { adoId: 1, branch: "feature/1-x" });

    assert.deepEqual([empty.ok, sent.length], [false, 0]);
    assert.deepEqual(refused, { ok: false, error: "Run 7 is still working on PBI-1" });
  });

  it("is a change that tells the agent to ask the user for the name and show it first", () => {
    assert.notEqual(savePbiBranchAction.effect, "read");
    assert.match(savePbiBranchAction.description, /Ask the user for the name and show it to them before calling/);
  });
});
