import { randomUUID } from "node:crypto";
import { ACTIONS, actionToolName, runAction, type Action, type ActionContext, type ActionImage, type PowerLoomPort } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import { defineTool, type ToolAnnotations, type ToolCallContext, type ToolDefinition, type ToolResult } from "@agenttools/runtime";
import type { z } from "zod";
import type { StagedCall } from "./models/StagedCall";

// A context without a PowerLoom port (a run's references, withPbiContext's): an action that reaches PowerLoom through it is
// a bug, so it fails loudly. A run's other action calls get a port (runActionContext).
const NO_POWERLOOM = new Proxy({}, { get: (_target, name) => () => Promise.reject(new Error(`agents can't run PowerLoom's ${String(name)}`)) }) as PowerLoomPort;

// Set on the tools createActionTool makes; a wrapper that copies a tool keeps it.
const ACTION_OF_TOOL = Symbol("action of a tool");

// A PowerLoom action as a tool (user decision 2026-10-13): one contract for the agents and for the chats, which run
// the same action through the MCP server. `fixed` inputs aren't the caller's to choose: they leave the tool's input
// and are set on every call (a chat's vault for the tools that write into it).
export function createActionTool<I>(name: string, action: Action<I, unknown>, context: ActionContext, fixed: Record<string, unknown> = {}): ToolDefinition<any> {
  return toolRunning(action, name, offeredIn(context, action), callingContextOf(context, action), fixed);
}

/**
 * The action's tool for a run that holds its write until it succeeds: the agent's call is noted instead of run, and a
 * continued run whose draft wasn't saved notes the earlier calls again. Chats and user actions' scripts run the action
 * itself, which writes at once.
 */
export function stagedActionToolOf<I>(action: Action<any, unknown>, context: ActionContext, staged: StagedCall<I>): ToolDefinition<any> {
  const offered: Action<I, unknown> = { name: action.name, effect: action.effect, description: staged.description, input: staged.input, replayOnResume: true, run: (_context, input) => staged.note(input) };

  const tool = toolRunning(action, actionToolName(action.name), offered, context, {});

  return staged.earlierInput ? replayingEarlierInput(tool, staged.earlierInput) : tool;
}

function replayingEarlierInput(tool: ToolDefinition<any>, earlierInput: (input: unknown) => unknown): ToolDefinition<any> {
  return Object.assign(tool, { replayHandler: (input: unknown) => tool.handler(earlierInput(input) as never) });
}

// `action` is the one the tool stands for; `offered` is it as this caller's tool describes and runs it.
function toolRunning<I>(action: Action<any, unknown>, name: string, offered: Action<I, unknown>, calling: ActionContext, fixed: Record<string, unknown>): ToolDefinition<any> {
  const shape = (offered.input as unknown as z.ZodObject<z.ZodRawShape>).shape;

  const tool = defineTool({
    name,
    description: offered.description,
    input: Object.fromEntries(Object.entries(shape).filter(([key]) => !(key in fixed))),
    annotations: annotationsOf(offered),
    ...(offered.verbatim ? { verbatim: true } : {}),
    ...(offered.restore ? { restore: restoreOf(offered, calling, fixed) } : {}),
    ...(offered.replayOnResume ? { replayOnResume: true } : {}),
    handler: async (input, call) => {
      const outcome = await runAction(offered, contextOfCall(calling, call), { ...input, ...fixed });

      return outcome.ok ? answerOf(offered as Action<unknown, unknown>, outcome.value) : { text: outcome.error, isError: true };
    },
  });

  return Object.assign(tool, { [ACTION_OF_TOOL]: action });
}

/** The action's tool under the action's own name, as agents and chats know it (`ref.read` → `ref_read`). */
export function actionToolOf<I>(action: Action<I, unknown>, context: ActionContext): ToolDefinition<any> {
  return createActionTool(actionToolName(action.name), action, context);
}

/** The action a tool runs, for a tool createActionTool made; undefined for a tool written by itself. */
export function actionOfTool(tool: ToolDefinition<any>): Action<unknown, unknown> | undefined {
  return (tool as { [ACTION_OF_TOOL]?: Action<unknown, unknown> })[ACTION_OF_TOOL];
}

/** Every action as a tool under its own name, for a tool catalogue; `fixedOf` gives an action's fixed inputs. */
export function actionTools(context: ActionContext, fixedOf: (action: Action<unknown, unknown>) => Record<string, unknown> = () => ({})): ToolDefinition<any>[] {
  return ACTIONS.map((action) => createActionTool(actionToolName(action.name), action, context, fixedOf(action)));
}

export { actionToolName };

export function agentActionContext(db: PowerLoomDb, backlogMount: string, sessionVault?: string): ActionContext {
  return { db, actor: "agent", powerloom: NO_POWERLOOM, skills: { names: async () => [] }, backlogMount, ...(sessionVault ? { sessionVault } : {}) };
}

// A session with a form of its own gets that; else a run's agent gets the action's run form, when it has one.
function offeredIn<I>(context: ActionContext, action: Action<I, unknown>): Action<I, unknown> {
  const form = action.sessionForm?.(context) ?? (context.run ? action.inRun : undefined);

  return form ? { ...action, ...form } : action;
}

// Only a call through the run form is marked as the agent's own: a user action's tool has none, so the built-ins its
// script invokes with this context don't get the run's rules.
function callingContextOf<I>(context: ActionContext, action: Action<I, unknown>): ActionContext {
  return context.run && action.inRun ? { ...context, callingRun: context.run } : context;
}

// A run's call gets its own key. Codex names no call id to a tool, so such a call gets a random one.
function contextOfCall(context: ActionContext, call?: ToolCallContext): ActionContext {
  return context.run ? { ...context, idempotencyKey: `${context.run.runId}:${call?.callId ?? randomUUID()}` } : context;
}

// An earlier call's input as the conversation kept it: one the action no longer accepts restores nothing.
function restoreOf<I>(action: Action<I, unknown>, context: ActionContext, fixed: Record<string, unknown>): (input: unknown, output: string) => void {
  return (input, output) => {
    const parsed = action.input.safeParse({ ...(input as object), ...fixed });

    if (parsed.success) {
      action.restore?.(context, parsed.data, output);
    }
  };
}

// Only an action that says so has images taken from its answer: a user action's script answers with whatever it likes.
function answerOf(action: Action<unknown, unknown>, value: unknown): ToolResult {
  if (!action.showsImages || typeof value !== "object" || value === null) {
    return { text: resultText(value) };
  }

  const { images = [], ...answer }: { images?: ActionImage[] } = value;

  return { text: resultText(answer), ...(images.length > 0 ? { images } : {}) };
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
