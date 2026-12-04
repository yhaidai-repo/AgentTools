import type { ToolDefinition } from "@agenttools/runtime";
import { checkVaultAccess, isVaultScoped, takesVault, type Action } from "@powerloom/core";
import type { z } from "zod";
import { actionOfTool } from "../actionTool";
import type { ChatVaultContext } from "./models/ChatVaultContext";

/**
 * A chat's tool of a built-in action, held to the chat's vaults in one place (user decision 2026-12-03): a vault it may
 * leave out, which is then the session's, and a vault or a vault's record outside the allowed ones refused. Tools of
 * what every vault shares, and tools that are no built-in action, stay as they are.
 */
export function vaultCheckedTool(tool: ToolDefinition<any>, context: ChatVaultContext): ToolDefinition<any> {
  const action = actionOfTool(tool);

  if (!action || !isVaultScoped(action)) {
    return tool;
  }

  return { ...tool, input: inputLeavingVaultOut(tool, action, context.sessionVault), handler: checkedHandler(tool, action, context) };
}

function inputLeavingVaultOut(tool: ToolDefinition<any>, action: Action<unknown, unknown>, session: string): ToolDefinition<any>["input"] {
  if (!takesVault(action)) {
    return tool.input;
  }

  const vault = tool.input.vault as z.ZodType;
  const optional = vault.safeParse(undefined).success ? vault : vault.optional();

  return { ...tool.input, vault: optional.describe(`${vault.description ?? "The vault"}. Left out: this chat's vault (${session})`) };
}

function checkedHandler(tool: ToolDefinition<any>, action: Action<unknown, unknown>, context: ChatVaultContext): ToolDefinition<any>["handler"] {
  return async (input, call) => {
    const access = { session: context.sessionVault, allowed: await context.allowedVaults() };
    const checked = await checkVaultAccess(context.db, action, input as Record<string, unknown>, access);

    if (!checked.ok) {
      return { text: checked.error, isError: true };
    }

    return tool.handler(checked.value as never, call);
  };
}
