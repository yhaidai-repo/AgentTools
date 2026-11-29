import { randomUUID } from "node:crypto";
import type { EventBody } from "../../EventSequence";
import type { AgentRequest } from "../../models/AgentRequest";
import type { Conversation } from "../../models/Conversation";
import type { ClaudeRun } from "./models/ClaudeRun";
import { AUTO_COMPACT_WINDOW_TOKENS } from "./sdkOptions";

export const AFTER_COMPACTION_STOP_MESSAGE = "The run stopped because the context filled up again right after each compaction, and it now resumes. Any background agent still running at that point was stopped: if its work is unfinished, start it again. Carry on with the task from where you stopped.";

const RESUMED_NOTE = "The run resumed after compaction stopped it: the context filled again right after each compaction. It carries on without the early compaction window.";

// A run that keeps no conversation writes one it removes at its end, so a compaction stop can be resumed. Only where the
// runner and the CLI share the state folder: elsewhere (the CLI's own home) the removal would miss the transcript.
export function temporaryConversation(request: AgentRequest): Conversation | undefined {
  const isStateFolderShared = Boolean(process.env.CLAUDE_CONFIG_DIR) && !request.env?.CLAUDE_CONFIG_DIR;

  return isStateFolderShared ? { id: randomUUID(), continues: null } : undefined;
}

export function canResume(run: ClaudeRun, conversation: Conversation | undefined): conversation is Conversation {
  return conversation !== undefined && run.mapper.stoppedByCompaction && !run.abort.stopReason && turnsLeft(run) > 0 && hasLargerWindow(run);
}

export function turnsLeft(run: ClaudeRun): number {
  return run.request.limits.maxTurns - run.mapper.turnCount;
}

// What the trace shows between the stopped query and the resumed one; the stopped query's background agents end with it.
export function resumeEvents(run: ClaudeRun): EventBody[] {
  return [...run.mapper.closeOpenSessions(), { type: "text", text: RESUMED_NOTE }];
}

// Lifting the early window changes nothing for a model whose own window is no larger.
function hasLargerWindow(run: ClaudeRun): boolean {
  const window = run.mapper.contextWindowOf(run.request.model.model);

  return window === undefined || window > AUTO_COMPACT_WINDOW_TOKENS;
}
