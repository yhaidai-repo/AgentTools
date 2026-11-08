import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addVaultResultOf } from "./addVaultResultOf";

describe("the result of adding a vault", () => {
  it("names the vault and what was prepared", () => {
    const result = addVaultResultOf({ ok: true, value: { vault: "docs", created: ["a", "b"] } });

    assert.equal(result.vault, "docs");
    assert.match(result.message, /^docs added, its folder and files prepared \(2 created\)\./);
  });

  it("carries the refusal and no vault", () => {
    assert.deepEqual(addVaultResultOf({ ok: false, error: "Not under the vaults root." }), { ok: false, message: "Not under the vaults root.", vault: null });
  });
});
