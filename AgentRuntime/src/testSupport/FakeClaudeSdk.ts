import type { Options, Query, SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import type { ClaudeSdk } from "../adapters/claude/models/ClaudeSdk";
import type { FakeQuery } from "./FakeQuery";

/** A Claude SDK that answers each query from `answers` in turn, and records the queries and the removed transcripts. */
export class FakeClaudeSdk implements ClaudeSdk {
  readonly queries: { options: Options; firstMessage: SDKUserMessage }[] = [];
  readonly removed: { id: string; dir: string | undefined }[] = [];
  /** The order in which queries were closed and transcripts removed. */
  readonly steps: ("closed" | "removed")[] = [];
  /** The error every removal throws, when set. */
  removalError: string | null = null;
  private started = 0;

  constructor(private readonly toolServer: string, private readonly answers: FakeQuery[]) {}

  query: ClaudeSdk["query"] = ({ prompt, options }) => {
    const answer = this.answers[this.started++];
    const stream = this.stream(answer, prompt as AsyncIterable<SDKUserMessage>, options ?? {});
    const end = stream.return.bind(stream);
    const close = (value: void) => {
      this.steps.push("closed");

      return end(value);
    };

    return Object.assign(stream, { return: close, mcpServerStatus: async () => [{ name: this.toolServer, status: "connected" }] }) as unknown as Query;
  };

  deleteSession: ClaudeSdk["deleteSession"] = async (id, options) => {
    this.steps.push("removed");
    this.removed.push({ id, dir: options?.dir });

    if (this.removalError) {
      throw new Error(this.removalError);
    }
  };

  private async *stream(answer: FakeQuery, prompt: AsyncIterable<SDKUserMessage>, options: Options) {
    for await (const firstMessage of prompt) {
      this.queries.push({ options, firstMessage });
    }

    yield* answer.messages;
    await answer.beforeEnd?.();

    if (answer.error) {
      throw new Error(answer.error);
    }
  }
}
