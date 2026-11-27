import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { captureDraftAction, createTaskAction, getVaultRegistersAction, readCodeRulesAction, readPbiAction, readRefAction, reportBugAction, reportFailureAction, type Action } from "@powerloom/core";
import { z } from "zod";
import { actionToolName } from "../actionTool";
import { WRITES_INTO_SESSION_VAULT } from "../sessionActionLimits";
import { chatTools } from "./catalog/everyTool";

const SHARED_WITH_RUNS: Action<any, unknown>[] = [readRefAction, readPbiAction, readCodeRulesAction, getVaultRegistersAction, reportBugAction, reportFailureAction, createTaskAction, captureDraftAction];

function publishedInput(action: Action<any, unknown>): string[] {
  const names = Object.keys((action.input as unknown as z.ZodObject<z.ZodRawShape>).shape);

  return WRITES_INTO_SESSION_VAULT.has(action.name) ? names.filter((name) => name !== "vault") : names;
}

describe("a chat's tool of an action runs share", () => {
  it("keeps the action's own description and input, whatever a run is offered", () => {
    const tools = chatTools();

    for (const action of SHARED_WITH_RUNS) {
      const tool = tools.find((entry) => entry.name === actionToolName(action.name))!;

      assert.equal(tool.description, action.description, action.name);
      assert.deepEqual(Object.keys(tool.input), publishedInput(action), action.name);
    }
  });
});
