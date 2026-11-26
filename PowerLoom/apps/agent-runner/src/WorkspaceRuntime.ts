import type { AgentEvent, AgentRequest, AgentRuntime, RunEndReason, SubscriptionQuery, SubscriptionReport } from "@agenttools/runtime";
import type { WorkspaceResolver } from "./WorkspaceResolver";

// A runtime that runs a request with a workspace in that workspace's worktree, and gives the repo back when the run ends,
// also when it fails or is stopped.
export class WorkspaceRuntime implements AgentRuntime {
  constructor(private readonly inner: AgentRuntime, private readonly workspaces: WorkspaceResolver) {}

  get provider(): string {
    return this.inner.provider;
  }

  get reportsSubscriptionInRuns(): boolean {
    return this.inner.reportsSubscriptionInRuns;
  }

  get conversations(): AgentRuntime["conversations"] {
    return this.inner.conversations;
  }

  // The run's last result says whether it finished: only a run that ended in success hands over its commits as one (KI-023).
  async *run(request: AgentRequest): AsyncIterable<AgentEvent> {
    const workspace = await this.workspaces.resolve(request);
    const ending = { reason: null as RunEndReason | null };

    try {
      yield* noteEnding(this.inner.run(workspace.request), ending);
    } finally {
      await workspace.release(undefined, ending.reason === "success");
    }
  }

  subscriptionUsage(query?: SubscriptionQuery): Promise<SubscriptionReport> {
    return this.inner.subscriptionUsage(query);
  }
}

async function* noteEnding(events: AsyncIterable<AgentEvent>, ending: { reason: RunEndReason | null }): AsyncIterable<AgentEvent> {
  for await (const event of events) {
    ending.reason = event.type === "result" ? event.reason : ending.reason;
    yield event;
  }
}
