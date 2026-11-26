import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CommandContext } from "../models/CommandContext";
import type { PbiPatch } from "../models/PbiPatch";
import { runCommand } from "./runCommand";
import { updatePbiCommand } from "./updatePbiCommand";

function recording(sent: PbiPatch[]): CommandContext {
  const updatePbi = async (adoId: number, patch: PbiPatch) => {
    sent.push(patch);

    return { ok: true, value: { adoId, changed: Object.keys(patch), branchType: patch.branchType ?? null, base: patch.base || null } };
  };

  return { actor: "human", db: null, powerloom: { updatePbi } } as unknown as CommandContext;
}

describe("pbi_update", () => {
  it("sends only the fields given", async () => {
    const sent: PbiPatch[] = [];

    const updated = await runCommand(updatePbiCommand, recording(sent), { adoId: 12345, branchType: "improvement" });

    assert.deepEqual(sent, [{ branchType: "improvement" }]);
    assert.equal(updated.ok, true);
  });

  it("sends the base alone, an empty one to clear it, so the branch needn't be restated", async () => {
    const sent: PbiPatch[] = [];

    await runCommand(updatePbiCommand, recording(sent), { adoId: 12345, base: " Production/7.267 " });
    await runCommand(updatePbiCommand, recording(sent), { adoId: 12345, base: "" });

    assert.deepEqual(sent, [{ base: "Production/7.267" }, { base: "" }]);
  });

  it("refuses a patch with no field or a value outside the field's choices, without calling PowerLoom", async () => {
    const sent: PbiPatch[] = [];

    const empty = await runCommand(updatePbiCommand, recording(sent), { adoId: 1 });
    const unknown = await runCommand(updatePbiCommand, recording(sent), { adoId: 1, branchType: "hotfix" });

    assert.deepEqual([empty.ok, unknown.ok], [false, false]);
    assert.equal(sent.length, 0);
  });

  it("is a change that tells the agent to ask for the values, show them first and change only what the user asked", () => {
    assert.notEqual(updatePbiCommand.effect, "read");
    assert.match(updatePbiCommand.description, /Ask the user for the new values, show them before calling, and send only what the user asked to change/);
  });
});
