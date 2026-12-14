import type { Options } from "@anthropic-ai/claude-agent-sdk";
import { EventSequence } from "../../EventSequence";
import type { AgentEvent } from "../../models/AgentEvent";
import type { AgentRequest } from "../../models/AgentRequest";
import type { AgentRuntime } from "../../models/AgentRuntime";
import type { Conversation } from "../../models/Conversation";
import { DEFAULT_SUB_AGENT_MAX_TURNS } from "../../models/RunLimits";
import type { SubscriptionQuery } from "../../models/SubscriptionQuery";
import type { SubscriptionReport } from "../../models/SubscriptionReport";
import { RunAbort } from "../../RunAbort";
import { ClaudeConversations } from "./ClaudeConversations";
import { probeWindows, readUsageCall, report } from "./claudeSubscription";
import { AFTER_COMPACTION_STOP_MESSAGE, canResume, resumeEvents, temporaryConversation, turnsLeft } from "./compactionRecovery";
import { loadClaudeSdk } from "./loadClaudeSdk";
import { MessageMapper } from "./MessageMapper";
import type { ClaudeRun } from "./models/ClaudeRun";
import type { ClaudeRuntimeOptions } from "./models/ClaudeRuntimeOptions";
import type { ClaudeSdk } from "./models/ClaudeSdk";
import type { SdkOptionsHost } from "./models/SdkOptionsHost";
import { buildSdkOptions } from "./sdkOptions";
import { SubAgentCap } from "./SubAgentCap";
import { ToolReports } from "./ToolReports";
import { TOOL_SERVER_NAME, sdkToolNamer } from "./toSdkTools";
import { firstMessageAfter, waitForToolServer } from "./toolServerGate";

// Claude via the Claude Agent SDK (options: sdkOptions).
// `keepConversations`: runs with a conversation write their transcript under CLAUDE_CONFIG_DIR and can be continued.
export class ClaudeAgentSdkRuntime implements AgentRuntime {
  readonly provider = "anthropic";
  readonly reportsSubscriptionInRuns = true;
  readonly conversations: ClaudeConversations | null;
  private lastSeen: SubscriptionReport | null = null;
  private readonly projectDir = process.cwd();

  constructor(keepConversations = false, private readonly options: ClaudeRuntimeOptions = {}) {
    this.conversations = keepConversations ? new ClaudeConversations() : null;
  }

  async *run(request: AgentRequest): AsyncIterable<AgentEvent> {
    const run = startRun(request);
    const kept = this.conversations ? request.conversation : undefined;
    const temporary = kept ? undefined : temporaryConversation(request);

    try {
      for await (const event of this.queries(run, kept ?? temporary)) {
        this.remember(event);
        yield event;
      }
    } catch (error) {
      yield run.events.next({ type: "error", message: error instanceof Error ? error.message : String(error) });
    } finally {
      run.abort.dispose(request.signal);
      await this.removeTranscript(temporary, request.cwd ?? this.projectDir);
    }

    // The run ends with the stream, not with a result message; an aborted or crashed run still ends with one result.
    for (const body of run.mapper.finish(run.abort.stopReason)) {
      yield run.events.next(body);
    }
  }

  // The free /usage call first; then, when the host allows it, one probe request; then what the latest run reported.
  async subscriptionUsage(query: SubscriptionQuery = {}): Promise<SubscriptionReport> {
    const free = await readUsageCall();

    if (free.windows.length > 0) {
      return free;
    }

    const probed = query.probe ? await this.probe() : null;

    return probed ?? this.lastSeen ?? free;
  }

  private async probe(): Promise<SubscriptionReport> {
    try {
      const probed = report(null, await probeWindows(), "the probe request reported no windows");

      this.lastSeen = probed.windows.length > 0 ? probed : this.lastSeen;

      return probed;
    } catch (error) {
      return report(null, [], `the probe request failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // A query the CLI stopped for compaction thrashing is resumed once without the early window, where that can help
  // (canResume); a stop that isn't resumed ends the run as any error result does.
  private async *queries(run: ClaudeRun, conversation: Conversation | undefined): AsyncIterable<AgentEvent> {
    try {
      yield* this.firstQuery(run, conversation);
    } catch (error) {
      // The SDK throws after an error result, so this throw is expected of a stop that is resumed.
      if (!canResume(run, conversation)) {
        throw error;
      }
    }

    if (canResume(run, conversation)) {
      yield* this.resumedQuery(run, conversation);
    }
  }

  private async *firstQuery(run: ClaudeRun, conversation: Conversation | undefined): AsyncIterable<AgentEvent> {
    const options = await this.buildOptions(run, run.request, { conversation });

    yield* streamEvents(await this.sdk(), options, run.request.firstMessage, run);
  }

  private async *resumedQuery(run: ClaudeRun, conversation: Conversation): AsyncIterable<AgentEvent> {
    const request = { ...run.request, limits: { ...run.request.limits, maxTurns: turnsLeft(run) } };
    const options = await this.buildOptions(run, request, { conversation, resumesAfterCompactionStop: true });

    yield* resumeEvents(run).map((body) => run.events.next(body));
    yield* streamEvents(await this.sdk(), options, AFTER_COMPACTION_STOP_MESSAGE, run);
  }

  private async sdk(): Promise<ClaudeSdk> {
    return this.options.sdk ?? loadClaudeSdk();
  }

  private buildOptions(run: ClaudeRun, request: AgentRequest, host: Pick<SdkOptionsHost, "conversation" | "resumesAfterCompactionStop">): Promise<Options> {
    return buildSdkOptions(request, run.abort, { ...host, projectDir: this.projectDir, apiProxied: this.options.apiProxied ?? false, toolReports: run.reports, subAgentPolicy: run.subAgents.policy });
  }

  private async removeTranscript(temporary: Conversation | undefined, dir: string): Promise<void> {
    if (!temporary) {
      return;
    }

    // Logged, not thrown: a transcript that can't be removed must not change how the run ended.
    await this.sdk().then((sdk) => sdk.deleteSession(temporary.id, { dir })).catch((error) => console.warn(`The temporary transcript ${temporary.id} of ${dir} was not removed:`, error));
  }

  private remember(event: AgentEvent): void {
    if (event.type === "rate_limit" && event.windows.length > 0) {
      this.lastSeen = report(null, event.windows, null, event.at);
    }
  }
}

function startRun(request: AgentRequest): ClaudeRun {
  const subAgents = new SubAgentCap(request.limits.subAgentMaxTurns ?? DEFAULT_SUB_AGENT_MAX_TURNS);

  return {
    request,
    abort: new RunAbort(request.limits.timeoutMs, request.signal),
    events: new EventSequence(request.runId),
    mapper: new MessageMapper(),
    reports: new ToolReports((callId) => subAgents.isSubAgentCall(callId)),
    subAgents,
  };
}

// The first message waits for the tool server (toolServerGate) and names the tools as the model calls them
// (sdkToolNamer), so the model's first calls find every tool. The tools' own progress reports go out before each message.
async function* streamEvents(sdk: ClaudeSdk, options: Options, message: string, run: ClaudeRun): AsyncIterable<AgentEvent> {
  const { request, mapper, reports, subAgents, events } = run;
  let serverReady: (status: string) => void = () => undefined;
  const ready = new Promise<string>((resolve) => { serverReady = resolve; });
  const firstMessage = sdkToolNamer(request.tools)(message);
  const session = sdk.query({ prompt: firstMessageAfter(ready, firstMessage), options });

  void waitForToolServer(session, TOOL_SERVER_NAME).then(serverReady);

  try {
    for await (const sdkMessage of session) {
      yield* [...mapper.mapToolReports(reports.drain()), ...mapper.map(sdkMessage), ...subAgents.observe(sdkMessage)].map((body) => events.next(body));
    }
  } finally {
    // Waits for the CLI to exit (the SDK bounds the wait), also after an abort: a transcript it is still writing would
    // outlive its removal.
    await session.return(undefined);
  }
}
