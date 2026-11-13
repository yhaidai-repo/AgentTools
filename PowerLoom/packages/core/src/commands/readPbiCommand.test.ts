import assert from "node:assert/strict";
import { it } from "node:test";
import { commandToolName } from "../commandToolName";
import { COMMANDS } from "./commandRegistry";
import { readPbiCommand } from "./readPbiCommand";
import { readRefCommand } from "./readRefCommand";

it("lists ref.read and its deprecated alias pbi.read, so ref_read and pbi_read both resolve over MCP", () => {
  const toolNames = COMMANDS.map((command) => commandToolName(command.name));

  assert.ok(toolNames.includes("ref_read"));
  assert.ok(toolNames.includes("pbi_read"));
});

it("answers pbi.read exactly as ref.read, under a description that names it deprecated", () => {
  assert.equal(readPbiCommand.run, readRefCommand.run);
  assert.equal(readPbiCommand.input, readRefCommand.input);
  assert.equal(readPbiCommand.effect, "read");
  assert.match(readPbiCommand.description, /^Deprecated alias of read_ref/);
});
