import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { describe, it } from "node:test";
import { installExpectedWarningFilter } from "./expectedWarnings";

function warning(code: string | undefined, message: string): Error {
  return Object.assign(new Error(message), { code });
}

describe("the runner's warning filter", () => {
  it("tells the SDK's canUseTool warning once at info level and prints it never", () => {
    const process = new EventEmitter();
    const printed: string[] = [];
    const told: string[] = [];

    process.on("warning", (printedWarning: Error) => printed.push(printedWarning.message));
    installExpectedWarningFilter(process, (message) => told.push(message));

    for (let run = 0; run < 3; run += 1) {
      process.emit("warning", warning("CLAUDE_SDK_CAN_USE_TOOL_SHADOWED", "canUseTool will not be invoked for: mcp__agent__list_docs"));
    }

    assert.deepEqual(printed, []);
    assert.equal(told.length, 1);
    assert.match(told[0], /CLAUDE_SDK_CAN_USE_TOOL_SHADOWED/);
  });

  it("still prints every other warning, with or without a code", () => {
    const process = new EventEmitter();
    const printed: string[] = [];

    process.on("warning", (printedWarning: Error) => printed.push(printedWarning.message));
    installExpectedWarningFilter(process, () => undefined);
    process.emit("warning", warning("DEP0040", "The punycode module is deprecated."));
    process.emit("warning", warning(undefined, "Possible EventEmitter memory leak detected."));

    assert.deepEqual(printed, ["The punycode module is deprecated.", "Possible EventEmitter memory leak detected."]);
  });
});
