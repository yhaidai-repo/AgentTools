import Link from "next/link";
import type { RunAgentSessionView } from "@powerloom/core";
import type { ReactNode } from "react";
import { LocalTime } from "../components/LocalTime";
import { MarkdownBlock } from "../components/MarkdownBlock";
import { Panel } from "../components/Panel";
import { formatDuration } from "../lib/format";
import { agentLabelOf } from "../lib/agentLabel";
import { outcomeDot } from "../lib/runOutcomes";
import type { AgentColorSource } from "../models/AgentColorSource";
import type { RunAgentSessionsProps } from "../models/RunAgentSessionsProps";
import { AgentTurnTrace } from "./AgentTurnTrace";

// The live sessions the agent started with other agents (start_agent, send_to_agent), one conversation per worker session, oldest first, each message
// in order: what it told them and the whole answer, a few lines each until opened, with the model, start, duration, status, cost and a link to the worker's own run,
// and, where the app can load a run's events, the worker's own messages and tool calls. Their cost is counted in this run's budget.
export function RunAgentSessions({ agentSessions, hrefs, loadRunEvents, isLive = false, sharedError = null, agents = [] }: RunAgentSessionsProps) {
  if (agentSessions.length === 0) {
    return null;
  }

  return (
    <Panel title={<span>Agent sessions{isLive && <> <small>live</small></>}</span>}>
      {conversationsOf(agentSessions).map((turns) => <AgentConversation key={`${turns[0].parentRunId}-${turns[0].threadRootRunId}`} turns={turns} hrefs={hrefs} loadRunEvents={loadRunEvents} sharedError={sharedError} agents={agents} />)}
    </Panel>
  );
}

function AgentConversation({ turns, hrefs, loadRunEvents, sharedError, agents }: { turns: RunAgentSessionView[]; agents: readonly AgentColorSource[] } & Pick<RunAgentSessionsProps, "hrefs" | "loadRunEvents" | "sharedError">) {
  return (
    <section className="agent-conversation">
      <h4 className="agent-conversation-head">{agentLabelOf(agents, turns[0].worker)} <small>{turns.length === 1 ? "1 message" : `${turns.length} messages`}</small></h4>
      <ol className="agent-turns">
        {turns.map((turn) => <AgentTurn key={turn.runId} turn={turn} hrefs={hrefs} loadRunEvents={loadRunEvents} sharedError={sharedError} agents={agents} />)}
      </ol>
    </section>
  );
}

function AgentTurn({ turn, hrefs, loadRunEvents, sharedError, agents }: { turn: RunAgentSessionView; agents: readonly AgentColorSource[] } & Pick<RunAgentSessionsProps, "hrefs" | "loadRunEvents" | "sharedError">) {
  return (
    <li className="agent-turn">
      <div className="agent-turn-meta">
        <span className={`dot ${dotOf(turn)}`} />
        <Link href={hrefs.run(turn.runId)}>{agentLabelOf(agents, turn.worker)}</Link>
        {turn.isFollowUp && <span className="file-meta">next message</span>}
        <span className="agent-turn-status">{statusOf(turn)}</span>
        <AgentTurnFacts turn={turn} />
        {turn.error && turn.error !== sharedError && <span className="agent-turn-error">{turn.error}</span>}
        {isEmptyAnswer(turn) && <span className="file-meta">empty answer</span>}
        <span className="item-state">{costOf(turn.costUsd)}</span>
      </div>
      <TurnText label="Message" preview={turn.message}><div className="text-block">{turn.message}</div></TurnText>
      <TurnAnswer turn={turn} />
      {loadRunEvents && <AgentTurnTrace runId={turn.runId} loadRunEvents={loadRunEvents} />}
    </li>
  );
}

// The worker's model, when its run started and how long it worked (so far, while it runs).
function AgentTurnFacts({ turn }: { turn: RunAgentSessionView }) {
  return (
    <>
      {turn.modelLabel && <span className="file-meta mono">{turn.modelLabel}</span>}
      <span className="file-meta"><LocalTime date={turn.startedAt} /></span>
      {turn.endedAt && <span className="file-meta">{formatDuration(new Date(turn.endedAt).getTime() - new Date(turn.startedAt).getTime())}</span>}
    </>
  );
}

// The worker's answer once it wrote one with text; a blank answer is named in the message's facts instead of opening on nothing.
function TurnAnswer({ turn }: { turn: RunAgentSessionView }) {
  if (turn.fullAnswer === null || isEmptyAnswer(turn)) {
    return null;
  }

  return <TurnText label="Answer" preview={turn.answer ?? ""}><MarkdownBlock text={turn.fullAnswer} /></TurnText>;
}

// A message or an answer: its first lines until opened, then all of it. Native details, so the mouse and the keyboard both open it.
function TurnText({ label, preview, children }: { label: string; preview: string; children: ReactNode }) {
  return (
    <details className="agent-turn-text">
      <summary><span className="fold-mark" aria-hidden="true">›</span><span className="agent-turn-label">{label}</span><span className="agent-turn-preview">{preview}</span></summary>
      {children}
    </details>
  );
}

// The sessions as conversations: one per asking run and thread, ordered by their first message, each with its messages oldest first.
function conversationsOf(sessions: readonly RunAgentSessionView[]): RunAgentSessionView[][] {
  const conversations = new Map<string, RunAgentSessionView[]>();

  for (const session of [...sessions].sort((a, b) => a.runId - b.runId)) {
    const key = `${session.parentRunId}-${session.threadRootRunId}`;
    const turns = conversations.get(key) ?? [];

    turns.push(session);
    conversations.set(key, turns);
  }

  return [...conversations.values()];
}

function dotOf(turn: RunAgentSessionView): string {
  return turn.fullAnswer === null ? outcomeDot(turn.outcome) : "ok";
}

function isEmptyAnswer(turn: RunAgentSessionView): boolean {
  return turn.fullAnswer !== null && turn.fullAnswer.trim() === "";
}

// The answer's own status once there is one; before that how the worker's run stands.
function statusOf(turn: RunAgentSessionView): string {
  if (turn.status !== null) {
    return turn.status;
  }

  return turn.outcome === "running" ? "working…" : turn.outcome;
}

function costOf(costUsd: number | null): string {
  return costUsd === null ? "cost unknown" : `$${costUsd.toFixed(4)}`;
}
