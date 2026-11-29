import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";

/** What one query of the fake Claude SDK answers: its messages, then the error it throws, when it has one. */
export interface FakeQuery {
  messages: SDKMessage[];
  error?: string;
  /** Runs after the last message, before the stream ends or throws. */
  beforeEnd?: () => void | Promise<void>;
}
