import { AGENT_DATA_NOTE, UNTRUSTED_REPORT_NOTE, escapeBlockText, hasInspectorBlock } from "@powerloom/core";
import type { SessionAnswer } from "./models/SessionAnswer";
import type { SessionFailure } from "./models/SessionFailure";
import type { SessionOutcome } from "./models/SessionOutcome";
import type { SessionReply } from "./models/SessionReply";
import type { SessionStarted } from "./models/SessionStarted";
import type { SessionState } from "./models/SessionState";
import type { SessionStatus } from "./models/SessionStatus";

const MAX_REPLY_CHARS = 12_000;

const NEXT_STEP: Record<SessionFailure["kind"], string> = {
  refused: "Go on without it, or ask the user.",
  approval: "Finish what doesn't depend on it, then write_result.",
  limit: "Go on without more messages to agents, or ask the user.",
  "no-slot": "Try again in a moment, go on without it, or ask the user.",
  failed: "Ask again with a clearer message, go on without it, or ask the user.",
  "timed-out": "Ask a narrower question, go on without it, or ask the user.",
  cancelled: "Don't start that work again unless the user asks; go on without it and report it as stopped.",
};

const STATE_TEXT: Record<SessionState, string> = {
  running: "running: it is working on your last message",
  waiting: "waiting for a message: it answered, and send_to_agent continues the conversation",
  done: "done: it answered, but its conversation was not kept, so it can't be continued",
  failed: "failed: its last message got no answer; send_to_agent can try again",
  stopped: "stopped",
};

/** What the caller reads as the tool result: an answer marked as data, a started session, a status, or why there is none. */
export function sessionText(outcome: SessionOutcome): { text: string; isError: boolean } {
  if (!outcome.ok) {
    return { text: failureText(outcome.failure), isError: true };
  }

  if ("reply" in outcome) {
    return { text: replyText(outcome.reply), isError: false };
  }

  return { text: "started" in outcome ? startedText(outcome.started) : statusText(outcome.status), isError: false };
}

function startedText(started: SessionStarted): string {
  if (started.isStillRunning) {
    return `${started.sessionId} with ${started.worker} is still running: you waited as long as one call may. Read it with agent_status (session ${started.sessionId}) when you need it, send it more with send_to_agent, end it with stop_agent.`;
  }

  return `Started ${started.sessionId} with ${started.worker}; it keeps working while you go on. Read it with agent_status (session ${started.sessionId}), send it more with send_to_agent, end it with stop_agent. Its cost is counted in your budget when it ends, and it is stopped when your run ends.`;
}

function statusText(status: SessionStatus): string {
  const run = status.runId === null ? "" : ` (RUN-${status.runId})`;
  const head = `${status.sessionId} with ${status.worker}${run}: ${STATE_TEXT[status.state]}.`;

  return status.latest ? `${head}\n${latestText(status.latest)}` : head;
}

function latestText(latest: SessionAnswer): string {
  return latest.ok ? replyText(latest.reply) : failureText(latest.failure);
}

function replyText(reply: SessionReply): string {
  const stopped = reply.stoppedBy ? ` It stopped at ${reply.stoppedBy}, so this is what it had so far.` : "";
  const text = escapeBlockText(reply.body);
  const body = text.length > MAX_REPLY_CHARS ? `${text.slice(0, MAX_REPLY_CHARS)}\n(cut)` : text;
  const inspectorNote = hasInspectorBlock(reply.body) ? [UNTRUSTED_REPORT_NOTE] : [];

  return [
    `<agent-reply from="${escapeBlockText(reply.worker)}" session="${reply.sessionId}" run="RUN-${reply.runId}" status="${reply.status}">`,
    `${AGENT_DATA_NOTE}${stopped}`,
    ...inspectorNote,
    "",
    body,
    "</agent-reply>",
    `Cost of this message: $${reply.costUsd.toFixed(4)}, counted in your budget. ${afterReplyText(reply)}`,
  ].join("\n");
}

function afterReplyText(reply: SessionReply): string {
  return reply.isCancelled
    ? `The user cancelled it, so ${reply.sessionId} is stopped. ${NEXT_STEP.cancelled}`
    : `Continue with send_to_agent and session ${reply.sessionId}.`;
}

function failureText(failure: SessionFailure): string {
  const run = failure.runId === null ? "" : ` (RUN-${failure.runId})`;
  const canContinue = failure.sessionId !== null && (failure.kind === "failed" || failure.kind === "timed-out");
  const again = canContinue ? ` You can still send it another message with send_to_agent and session ${failure.sessionId}.` : "";

  return `No answer: ${failure.reason}${run}. ${NEXT_STEP[failure.kind]}${again}`;
}
