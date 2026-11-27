import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { VaultActions } from "./models/VaultActions";
import type { VaultFixture } from "./testing/models/VaultFixture";
import { vaultFixture } from "./testing/vaultFixture";

describe("a load's progress", () => {
  let fixture: VaultFixture;

  beforeEach(async () => {
    fixture = await vaultFixture();
  });
  afterEach(() => fixture.remove());

  // Both manifests are refused before anything is built, so no Deno is needed.
  it("tells what is done after each action", async () => {
    await fixture.add("first", { manifest: { version: "" } });
    await fixture.add("second", { manifest: { version: "" } });
    const told: string[][] = [];

    const loaded = await fixture.loader().load(fixture.vault, (soFar: VaultActions) => told.push(soFar.errors.map(({ name }) => name)));

    assert.deepEqual(told, [["first"], ["first", "second"]]);
    assert.equal(loaded.errors.length, 2);
  });
});
