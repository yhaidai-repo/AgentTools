import { actionGrantKey, type AgentCapabilities, type AgentConfigStore, type AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import { declarationOf, grantStateOf, listedUserAction, userActionToolName, type ActionContext, type UserAction } from "@powerloom/core";
import { createActionTool } from "../actionTool";

/**
 * The vault's user actions the agent holds a grant in force for, as tools: its calls run as the given context. Each call
 * asks the stored agent again, so a grant taken away or changed stops an open session's tool at once.
 */
export function grantedActionTools(config: Pick<AgentConfigStore, "get">, agent: AgentDefinition, vault: string, actions: UserAction[], context: ActionContext): ToolDefinition<any>[] {
  return actions
    .filter((action) => isGranted(agent.capabilities, vault, action))
    .map((action) => {
      const tool = createActionTool(userActionToolName(action.name), action, context);
      const stillGranted = async () => {
        const stored = await config.get(agent.id);

        return stored !== null && isGranted(stored.capabilities, vault, action);
      };

      return checkedAtEachCall(tool, stillGranted);
    });
}

function checkedAtEachCall(tool: ToolDefinition<any>, stillGranted: () => Promise<boolean>): ToolDefinition<any> {
  return {
    ...tool,
    handler: async (input) => {
      if (!(await stillGranted())) {
        return { text: `${tool.name} isn't granted any more: a person took the grant away, or granted another version of the action.`, isError: true };
      }

      return tool.handler(input);
    },
  };
}

function isGranted(capabilities: AgentCapabilities, vault: string, action: UserAction): boolean {
  return grantStateOf(capabilities, actionGrantKey(vault, action.name), declarationOf(listedUserAction(action))) === "granted";
}
