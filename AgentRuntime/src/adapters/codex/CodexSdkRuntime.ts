import { Codex, type ThreadEvent } from "@openai/codex-sdk";
import { mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { EventSequence, type EventBody } from "../../EventSequence";
import type { AgentEvent } from "../../models/AgentEvent";
import type { AgentRequest } from "../../models/AgentRequest";
import type { AgentRuntime } from "../../models/AgentRuntime";
import { DEFAULT_MAX_TOOL_CALLS, DEFAULT_SUB_AGENT_MAX_TURNS } from "../../models/RunLimits";
import type { ToolDefinition } from "../../models/ToolDefinition";
import type { SubscriptionQuery } from "../../models/SubscriptionQuery";
import type { SubscriptionReport } from "../../models/SubscriptionReport";
import { RunAbort } from "../../RunAbort";
import { CodexConversations } from "./CodexConversations";
import { isAuthRefusal } from "../../limits/isAuthRefusal";
import { CodexEventMapper } from "./CodexEventMapper";
import { CodexRollouts } from "./CodexRollouts";
import { CodexSubAgentCap } from "./CodexSubAgentCap";
import { CodexSubSessions } from "./CodexSubSessions";
import { CodexUsageMeter } from "./CodexUsageMeter";
import { threadFolder } from "./threadFolder";
import { codexOptions, codexThreadOptions } from "./codexOptions";
import { CodexSubscription } from "./CodexSubscription";
import { codexTextRewriter } from "./codexToolNames";
import { codexTools } from "./codexTools";
import { CodexToolServer } from "./CodexToolServer";
import type { CodexClientFactory } from "./models/CodexClientFactory";
import type { CodexRuntimeOptions } from "./models/CodexRuntimeOptions";

// The completed items after which the rollouts are read again. `collab_tool_call` (not in the SDK's types) is the main
// thread starting or waiting for a sub-agent: a run that waits on its sub-agents makes no other item for minutes.
const METERED_ITEMS: string[] = ["agent_message", "mcp_tool_call", "collab_tool_call"];

export class CodexSdkRuntime implements AgentRuntime {
  readonly provider = "openai-codex";
  readonly reportsSubscriptionInRuns = true;
  readonly conversations: CodexConversations | null;
  private readonly codexHome: string;
  private readonly subscription: CodexSubscription;
  private readonly rollouts: CodexRollouts;

  constructor(options: CodexRuntimeOptions, private readonly createClient: CodexClientFactory = (config) => new Codex(config)) {
    this.codexHome = resolve(options.codexHome);
    this.conversations = options.keepConversations ? new CodexConversations(this.codexHome) : null;
    this.subscription = new CodexSubscription(this.codexHome);
    this.rollouts = new CodexRollouts(this.codexHome);
  }

  async *run(request: AgentRequest): AsyncIterable<AgentEvent> {
    const sequence = new EventSequence(request.runId);
    const abort = new RunAbort(request.limits.timeoutMs, request.signal);
    const mapper = new CodexEventMapper(request.model.model);
    const meter = new CodexUsageMeter(this.rollouts, request.model.model);
    const subAgents = new CodexSubAgentCap(request.limits.subAgentMaxTurns ?? DEFAULT_SUB_AGENT_MAX_TURNS);
    const spawned = new CodexSubSessions(this.rollouts);
    const started = Date.now();
    let directory: string | null = null;
    let server: CodexToolServer | null = null;
    let requested = false;
    let stoppedAtBoundary = true;

    try {
      abort.controller.signal.throwIfAborted();
      await mkdir(this.codexHome, { recursive: true });
      directory = await threadFolder(this.codexHome);
      const tools = codexTools(request, abort.controller.signal);

      server = await CodexToolServer.start(tools, abort.controller.signal, codexTextRewriter(tools, request.workspace?.gsd === true), subAgents);

      for await (const event of this.stream(request, tools, directory, server, abort.controller.signal, meter, spawned, () => { requested = true; })) {
        yield* [...subAgents.drain(), ...(await this.metered(event, mapper.map(event), mapper, meter, spawned))].map((body) => sequence.next(body));
        await this.remember(request, event);

        if (this.exceeded(request, mapper, abort)) {
          // Aborting stops new work; a terminal usage event already buffered by the SDK is still accounting evidence.
          continue;
        }

        yield* (await this.subscriptionEvents(event, mapper)).map((body) => sequence.next(body));
      }
    } catch (error) {
      stoppedAtBoundary = error === abort.controller.signal.reason || (error instanceof Error && error.name === "AbortError");
      yield* this.failure(error, mapper, abort).map((body) => sequence.next(body));
    } finally {
      abort.dispose(request.signal);
      await this.cleanup(server, directory);
    }

    // Sub-agent turns counted after the stream's last event.
    yield* subAgents.drain().map((body) => sequence.next(body));

    // A run cut off before its turn completed: what the rollouts counted since the last report, after the sessions of the
    // sub-agents they count for; sub-agents still working end unfinished.
    yield* (await spawned.update(mapper.threadId)).map((body) => sequence.next(body));
    yield* (await meter.usage(mapper.threadId)).map((body) => sequence.next(body));
    yield* spawned.closeOpen().map((body) => sequence.next(body));
    yield sequence.next({
      type: "result",
      reason: abort.stopReason ?? mapper.reason,
      turns: mapper.turns,
      durationMs: Date.now() - started,
      providerCostUsd: null,
      message: mapper.message,
      ...(mapper.resetsAt ? { resetsAt: mapper.resetsAt } : {}),
      ...(requested && this.wasRefused(mapper, abort) ? { refusedBeforeModel: true } : {}),
      usageComplete: !requested || mapper.usageComplete || (stoppedAtBoundary && mapper.reason === "max-turns" && !abort.stopReason && await meter.settledAtTurnLimit(mapper.threadId)),
    });
  }

  // The provider refused the run (a usage limit or the login) before the model did anything. A run we stopped (abort, timeout)
  // may have spent, and so may one a 5xx or a dropped stream ended: only an explicit refusal counts.
  private wasRefused(mapper: CodexEventMapper, abort: RunAbort): boolean {
    const isRefusal = mapper.reason === "rate-limited" || isAuthRefusal(mapper.message ?? "");

    return isRefusal && !mapper.hadModelActivity && !abort.controller.signal.aborted;
  }

  async subscriptionUsage(_query: SubscriptionQuery = {}): Promise<SubscriptionReport> {
    return this.subscription.usage();
  }

  private async *stream(request: AgentRequest, tools: ToolDefinition<any>[], directory: string, server: CodexToolServer, signal: AbortSignal, meter: CodexUsageMeter, spawned: CodexSubSessions, onRequest: () => void): AsyncIterable<ThreadEvent> {
    const client = this.createClient(codexOptions(request, this.codexHome, server, tools));
    const options = codexThreadOptions(request, directory);
    const resume = await this.resumedThread(request);

    await Promise.all([meter.begin(resume), spawned.begin(resume)]);
    const thread = resume ? client.resumeThread(resume, options) : client.startThread(options);

    signal.throwIfAborted();

    onRequest();
    const stream = await thread.runStreamed(codexTextRewriter(tools, request.workspace?.gsd === true)(request.firstMessage), { signal });

    for await (const event of stream.events) {
      if (event.type !== "turn.completed") signal.throwIfAborted();

      yield event;
    }
  }

  // Tokens as the run goes (the budget sees them), not only when its turn completes: after each tool call, message or
  // sub-agent call from the rollouts, and at the turn's end the rollouts' remainder (or the turn's own usage when the
  // rollout has none). The sessions of the sub-agents come first, so their usage names a session the trace has seen.
  private async metered(event: ThreadEvent, bodies: EventBody[], mapper: CodexEventMapper, meter: CodexUsageMeter, spawned: CodexSubSessions): Promise<EventBody[]> {
    if (event.type === "turn.completed") {
      return [...bodies.filter((body) => body.type !== "usage"), ...(await spawned.update(mapper.threadId)), ...(await meter.atTurnEnd(mapper.threadId, bodies.filter((body) => body.type === "usage")))];
    }

    if (event.type === "item.completed" && METERED_ITEMS.includes(event.item.type)) {
      return [...bodies, ...(await spawned.update(mapper.threadId)), ...(await meter.usage(mapper.threadId))];
    }

    return bodies;
  }

  // A run ends as at its turn limit when it passes either cap. Codex has no model-turn budget: a turn is a completed agent
  // message. Tool calls are capped on their own: a GSD run makes hundreds of them for a few messages, and a run that only
  // calls tools would never reach the turn limit.
  private exceeded(request: AgentRequest, mapper: CodexEventMapper, abort: RunAbort): boolean {
    const reason = this.limitReached(request, mapper);

    if (!reason) {
      return false;
    }

    mapper.reason = "max-turns";
    mapper.message = reason;
    abort.controller.abort("max-turns");

    return true;
  }

  private limitReached(request: AgentRequest, mapper: CodexEventMapper): string | null {
    const maxToolCalls = request.limits.maxToolCalls ?? DEFAULT_MAX_TOOL_CALLS;

    if (mapper.turns > request.limits.maxTurns) {
      return "Completed agent messages exceeded maxTurns.";
    }

    return mapper.toolCalls > maxToolCalls ? `The run made more than ${maxToolCalls} tool calls, the cap of its "Tool calls per run" option (maxToolCalls); it stopped as at its turn limit.` : null;
  }

  private async subscriptionEvents(event: ThreadEvent, mapper: CodexEventMapper) {
    if (event.type !== "turn.completed" || !mapper.threadId) {
      return [];
    }

    return this.subscription.event(mapper.threadId);
  }

  private failure(error: unknown, mapper: CodexEventMapper, abort: RunAbort) {
    if (abort.controller.signal.aborted) {
      return [];
    }

    const message = error instanceof Error ? error.message : String(error);

    mapper.noteFailure(message);

    return [{ type: "error" as const, message }];
  }

  private async resumedThread(request: AgentRequest): Promise<string | null> {
    if (!this.conversations || !request.conversation?.continues) {
      return null;
    }

    const thread = await this.conversations.threadOf(request.conversation.continues);

    if (!thread || !await this.conversations.exists(request.conversation.continues)) {
      throw new Error("The Codex conversation to continue was not found.");
    }

    return thread;
  }

  private async remember(request: AgentRequest, event: ThreadEvent): Promise<void> {
    if (event.type === "thread.started" && request.conversation && this.conversations) {
      await this.conversations.remember(request.conversation.id, event.thread_id);
    }
  }

  private async cleanup(server: CodexToolServer | null, directory: string | null): Promise<void> {
    await Promise.allSettled([server?.close(), directory ? rm(directory, { recursive: true, force: true }) : undefined]);
  }
}
