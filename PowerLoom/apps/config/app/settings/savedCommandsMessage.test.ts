import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RepoBuildCommands } from "@powerloom/core";
import { savedCommandsMessage } from "./savedCommandsMessage";

const NONE: RepoBuildCommands = { repo: "Shop", build: null, test: null, restore: null, siblings: [], areas: [], checks: [] };
const CHECKS = [{ name: "types", command: "tsc --noEmit" }];

describe("savedCommandsMessage", () => {
  it("does not say coding runs use the commands when only checks were saved", () => {
    const message = savedCommandsMessage({ ...NONE, checks: CHECKS });

    assert.equal(message, "Saved. Reviews run the checks when the Better Review agent's Config grants Run compiler and analyzer checks.");
    assert.doesNotMatch(message, /coding run/);
  });

  it("names coding runs for a build or test, and the checks too when both are saved", () => {
    assert.equal(savedCommandsMessage({ ...NONE, build: "make" }), "Saved. The next coding run on this repo builds and tests with them.");
    assert.match(savedCommandsMessage({ ...NONE, test: "make test", checks: CHECKS }), /coding run.*Reviews run the checks/);
  });

  it("says no commands were saved when everything is empty", () => {
    assert.match(savedCommandsMessage(NONE), /No commands/);
  });
});
