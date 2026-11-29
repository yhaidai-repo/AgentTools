import type { AgentEvent } from "@agenttools/runtime";
import { SubAgentTurnTotals } from "@powerloom/core";
import { REPLAY_RUN } from "../resume/replayDraft";

const LAST_TEXTS = 3;
const LAST_WORDS_CHARS = 4_000;

// What the run has used of its turns, counted by the main agent's tool calls (close to the runtime's turn count: a turn
// that makes several calls counts each, a turn without a call none), the turns of its sub-agents apart, and its latest
// words, which a run stopped by a limit without a result keeps as its partial result. A sub-agent's calls don't count
// against the run's turns, and a replay's calls aren't the run's own.
export class RunMeter {
  private calls = 0;
  private texts: string[] = [];
  private readonly subAgentTotals = new SubAgentTurnTotals();

  observe(event: AgentEvent): void {
    if (event.runId === REPLAY_RUN) {
      return;
    }

    if (event.type === "tool_call" && !event.sessionId) {
      this.calls += 1;
    }

    if (event.type === "sub_agent_turn") {
      this.subAgentTotals.record(event.subAgentId, event.turns);
    }

    if (event.type === "text") {
      this.texts = [...this.texts, event.text.trim()].slice(-LAST_TEXTS);
    }
  }

  get toolCalls(): number {
    return this.calls;
  }

  /** The turns of all sub-agents together. */
  get subAgentTurns(): number {
    return this.subAgentTotals.turns;
  }

  get lastWords(): string {
    return this.texts.join("\n\n").slice(-LAST_WORDS_CHARS);
  }
}
