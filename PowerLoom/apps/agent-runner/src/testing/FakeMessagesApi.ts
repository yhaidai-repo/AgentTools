import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

const USAGE = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const SUBAGENT_MARKER = "SUBAGENT-PROMPT";

/** One scripted tool call of the model. `before` runs first, while the model "thinks": what the sandbox's commands would have done in the meantime. */
export type ScriptedCall = [tool: string, input: Record<string, unknown>, before?: () => Promise<void> | void];

/** What came back for a scripted call. */
export interface CallResult {
  tool: string;
  text: string;
  isError: boolean;
}

/** A Messages API that plays a script instead of a model (no model is called, nothing is paid): it answers the main conversation with the scripted tool
 *  calls one after the other, then with "done", and a sub-agent's conversation (its first message holds SUBAGENT_MARKER) with "done" at once. The real CLI is
 *  pointed at it through ANTHROPIC_BASE_URL. `results` holds what each call came back with. */
export class FakeMessagesApi {
  readonly results: CallResult[] = [];
  readonly requests: any[] = [];
  private server: Server | null = null;

  constructor(private readonly script: ScriptedCall[]) {}

  static readonly SUBAGENT_MARKER = SUBAGENT_MARKER;

  async start(): Promise<string> {
    this.server = createServer((request, response) => this.onRequest(request.url ?? "", request, response));
    await new Promise<void>((resolve) => this.server!.listen(0, "127.0.0.1", resolve));

    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  stop(): void {
    this.server?.closeAllConnections();
    this.server?.close();
  }

  private onRequest(url: string, request: NodeJS.ReadableStream, response: ServerResponse): void {
    let data = "";

    request.on("data", (chunk) => (data += chunk));
    request.on("end", () => {
      if (!url.startsWith("/v1/messages") || url.includes("count_tokens")) {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(url.includes("count_tokens") ? '{"input_tokens":1}' : "{}");

        return;
      }

      void this.reply(JSON.parse(data), response);
    });
  }

  private async reply(body: any, response: ServerResponse): Promise<void> {
    this.requests.push(body);

    const messages = body.messages ?? [];
    const toolResults = messages.flatMap((message: any) => (Array.isArray(message.content) ? message.content : [])).filter((part: any) => part.type === "tool_result");
    const isSubagent = JSON.stringify(messages[0] ?? "").includes(SUBAGENT_MARKER);
    const isMain = !isSubagent && (body.tools ?? []).length > 0;
    const step = isMain ? this.script[toolResults.length] : undefined;

    await step?.[2]?.();

    if (isMain && toolResults.length > 0) {
      this.record(toolResults.length - 1, toolResults[toolResults.length - 1]);
    }

    const message = { id: `msg_${this.requests.length}`, type: "message", role: "assistant", model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: USAGE };

    if (!body.stream) {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ ...message, content: [{ type: "text", text: "ok" }], stop_reason: "end_turn" }));

      return;
    }

    response.writeHead(200, { "content-type": "text/event-stream" });
    (step ? toolUseEvents(message, step, toolResults.length) : textEvents(message)).forEach(([name, data]) => response.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`));
    response.end();
  }

  private record(index: number, result: any): void {
    const text = typeof result.content === "string" ? result.content : JSON.stringify(result.content);

    this.results[index] = { tool: this.script[index]?.[0] ?? "", text, isError: result.is_error === true };
  }
}

type Events = Array<[string, unknown]>;

function toolUseEvents(message: object, step: ScriptedCall, at: number): Events {
  return [
    ["message_start", { type: "message_start", message }],
    ["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: `toolu_${at}`, name: step[0], input: {} } }],
    ["content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: JSON.stringify(step[1]) } }],
    ["content_block_stop", { type: "content_block_stop", index: 0 }],
    ["message_delta", { type: "message_delta", delta: { stop_reason: "tool_use", stop_sequence: null }, usage: USAGE }],
    ["message_stop", { type: "message_stop" }],
  ];
}

function textEvents(message: object): Events {
  return [
    ["message_start", { type: "message_start", message }],
    ["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }],
    ["content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "done" } }],
    ["content_block_stop", { type: "content_block_stop", index: 0 }],
    ["message_delta", { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: USAGE }],
    ["message_stop", { type: "message_stop" }],
  ];
}
