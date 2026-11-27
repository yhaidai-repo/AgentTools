import { randomUUID } from "node:crypto";
import { ACTIONS, actionToolName, runAction, type Action, type ActionContext, type PowerLoomPort } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import { defineTool, type ToolAnnotations, type ToolCallContext, type ToolDefinition } from "@agenttools/runtime";
import type { z } from "zod";

// A run's reading context (read_ref, read_pbi) has no PowerLoom port: an action that reaches PowerLoom through it is a bug,
// so it fails loudly. A granted user action's call gets a context of its own (runUserActionContext).
const NO_POWERLOOM = new Proxy({}, { get: (_target, name) => () => Promise.reject(new Error(`agents can't run PowerLoom's ${String(name)}`)) }) as PowerLoomPort;

// A PowerLoom action as a tool (user decision 2026-10-13): one contract for the agents and for the chats, which run
// the same action through the MCP server. `fixed` inputs aren't the caller's to choose: they leave the tool's input
// and are set on every call (a chat's vault for the tools that write into it).
export function createActionTool<I>(name: string, action: Action<I, unknown>, context: ActionContext, fixed: Record<string, unknown> = {}): ToolDefinition<any> {
  const shape = (action.input as unknown as z.ZodObject<z.ZodRawShape>).shape;

  return defineTool({
    name,
    description: action.description,
    input: Object.fromEntries(Object.entries(shape).filter(([key]) => !(key in fixed))),
    annotations: annotationsOf(action),
    handler: async (input, call) => {
      const outcome = await runAction(action, contextOfCall(context, call), { ...input, ...fixed });

      return outcome.ok ? { text: resultText(outcome.value) } : { text: outcome.error, isError: true };
    },
  });
}

/** Every action as a tool, named for a tool catalogue (`ref.read` → `ref_read`); `fixedOf` gives an action's fixed inputs. */
export function actionTools(context: ActionContext, fixedOf: (action: Action<unknown, unknown>) => Record<string, unknown> = () => ({})): ToolDefinition<any>[] {
  return ACTIONS.map((action) => createActionTool(actionToolName(action.name), action, context, fixedOf(action)));
}

export { actionToolName };

export function agentActionContext(db: PowerLoomDb, backlogMount: string, sessionVault?: string): ActionContext {
  return { db, actor: "agent", powerloom: NO_POWERLOOM, skills: { names: async () => [] }, backlogMount, ...(sessionVault ? { sessionVault } : {}) };
}

// A run's call gets its own key. Codex names no call id to a tool, so such a call gets a random one.
function contextOfCall(context: ActionContext, call?: ToolCallContext): ActionContext {
  return context.runId ? { ...context, idempotencyKey: `${context.runId}:${call?.callId ?? randomUUID()}` } : context;
}

// The action's effect as the hints a client gates on; a plain write says so too, so the Tools tab can mark it as writing.
// One that needs a person's yes is never marked read-only: a client runs those without asking.
function annotationsOf(action: Action<unknown, unknown>): ToolAnnotations {
  if (action.effect === "read" && !action.needsPersonYes) {
    return { readOnly: true };
  }

  return action.effect === "destructive" ? { destructive: true } : { readOnly: false };
}

// An action that answers with text (e.g. ref.read) gives the agent just the text, led by the file it is when it names one
// (`File: <vault>/<path>` in the backlog vault); anything else comes as JSON.
function resultText(value: unknown): string {
  const { text, file } = (value ?? {}) as { text?: unknown; file?: unknown };

  if (typeof text !== "string") {
    return JSON.stringify(value, null, 2);
  }

  return typeof file === "string" && file !== "" ? `File: ${file}\n\n${text}` : text;
}
