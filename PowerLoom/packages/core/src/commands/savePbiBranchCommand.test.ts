import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CommandContext } from "../models/CommandContext";
import { runCommand } from "./runCommand";
import { savePbiBranchCommand } from "./savePbiBranchCommand";

function recording(sent: string[], refusal: string | null = null): CommandContext {
  const savePbiWorkBranch = async (adoId: number, branch: string) => {
    sent.push(branch);

    return refusal ? { ok: false, error: refusal } : { ok: true, value: { adoId, branch, previousBranch: null, movedChildren: [] } };
  };

  return { actor: "human", db: null, powerloom: { savePbiWorkBranch } } as unknown as CommandContext;
}

describe("pbi_saveBranch", () => {
  it("sends the branch name the user gave, trimmed", async () => {
    const sent: string[] = [];

    const saved = await runCommand(savePbiBranchCommand, recording(sent), { adoId: 12345, branch: "  feature/12345-short-title " });

    assert.deepEqual(sent, ["feature/12345-short-title"]);
    assert.equal(saved.ok, true);
  });

  it("refuses an empty name without calling PowerLoom and passes PowerLoom's refusal on", async () => {
    const sent: string[] = [];

    const empty = await runCommand(savePbiBranchCommand, recording(sent), { adoId: 1, branch: "  " });
    const refused = await runCommand(savePbiBranchCommand, recording([], "Run 7 is still working on PBI-1"), { adoId: 1, branch: "feature/1-x" });

    assert.deepEqual([empty.ok, sent.length], [false, 0]);
    assert.deepEqual(refused, { ok: false, error: "Run 7 is still working on PBI-1" });
  });

  it("is a change that tells the agent to ask the user for the name and show it first", () => {
    assert.notEqual(savePbiBranchCommand.effect, "read");
    assert.match(savePbiBranchCommand.description, /Ask the user for the name and show it to them before calling/);
  });
});
