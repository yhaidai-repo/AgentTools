import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { vaultAccessChoices } from "./vaultAccessForm";

// The form as the browser posts it: each shown vault's name, and per vault the switches left on.
function posted(vaults: string[], on: Record<string, string[]>): FormData {
  const form = new FormData();

  vaults.forEach((vault) => form.append("vaultAccessVault", vault));

  for (const [vault, others] of Object.entries(on)) {
    others.forEach((other) => form.append(`vaultAccess:${vault}`, other));
  }

  return form;
}

describe("the Config form's Vaults setting", () => {
  it("saves per vault the other vaults switched on, and leaves out a vault with none", () => {
    const choices = vaultAccessChoices(posted(["personal", "work"], { work: ["personal"] }));

    assert.deepEqual(choices, { work: ["personal"] });
  });

  it("drops a vault the form didn't show and a vault allowed for itself", () => {
    const choices = vaultAccessChoices(posted(["personal", "work"], { work: ["work", "removed", "personal"] }));

    assert.deepEqual(choices, { work: ["personal"] });
  });

  it("takes every switch off as an empty setting, and changes nothing for a form without the section", () => {
    assert.deepEqual(vaultAccessChoices(posted(["personal", "work"], {})), {});
    assert.equal(vaultAccessChoices(new FormData()), null);
  });
});
