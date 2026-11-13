import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { ScriptedStep } from "./models/ScriptedStep";

const USAGE = { input_tokens: 100, input_tokens_details: { cached_tokens: 0 }, output_tokens: 10, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 110 };
const RUN_TOOLS = "mcp__agent";

/** A Responses API that plays a script instead of a model (no model is called, nothing is paid): it answers the main conversation with the scripted tool calls
 *  one after the other, then with "done"; a request of another conversation (a sub-agent, its `prompt_cache_key` differs) is answered with "done" at once. The real
 *  Codex CLI is pointed at it by the `model_provider` of its CODEX_HOME. `requests` holds every request body, in order. */
export class FakeResponsesApi {
  readonly requests: any[] = [];
  private server: Server | null = null;
  private mainKey = "";
  private step = 0;

  constructor(private readonly script: ScriptedStep[]) {}

  /** The base URL of the API (`…/v1`). */
  async start(): Promise<string> {
    this.server = createServer((request, response) => this.onRequest(request.method ?? "", request.url ?? "", request, response));
    await new Promise<void>((resolve) => this.server!.listen(0, "127.0.0.1", resolve));

    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/v1`;
  }

  stop(): void {
    this.server?.closeAllConnections();
    this.server?.close();
  }

  /** The `config.toml` text that makes Codex use this API with no sign-in. */
  static providerConfig(baseUrl: string): string {
    return ['model_provider = "scripted"', "", "[model_providers.scripted]", 'name = "scripted"', `base_url = "${baseUrl}"`, 'wire_api = "responses"', "requires_openai_auth = false", ""].join("\n");
  }

  /** The text of everything the model was sent in request `index`, as one string to search. */
  textOf(index: number): string {
    return JSON.stringify(this.requests[index] ?? {});
  }

  /** What the model was sent back as the results of its tool calls, in order (the last request holds the whole history). */
  toolOutputs(): string[] {
    const items = (this.requests.at(-1)?.input ?? []) as { type?: string; output?: unknown }[];

    return items.filter((item) => item.type === "function_call_output").map((item) => (typeof item.output === "string" ? item.output : JSON.stringify(item.output)));
  }

  private onRequest(method: string, url: string, request: NodeJS.ReadableStream, response: ServerResponse): void {
    let data = "";

    request.on("data", (chunk) => (data += chunk));
    request.on("end", () => {
      if (method !== "POST" || !url.includes("/responses")) {
        response.writeHead(404).end();

        return;
      }

      void this.reply(JSON.parse(data || "{}"), response);
    });
  }

  private async reply(body: any, response: ServerResponse): Promise<void> {
    this.requests.push(body);
    this.mainKey = this.mainKey || String(body.prompt_cache_key);

    const scripted = body.prompt_cache_key === this.mainKey ? this.script[this.step++] : undefined;

    await scripted?.before?.();

    const items = scripted ? [functionCall(scripted, `call_${this.step}`)] : [message("done")];
    const id = `resp_${this.requests.length}`;
    const send = (type: string, data: object) => response.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);

    response.writeHead(200, { "content-type": "text/event-stream" });
    send("response.created", { response: { id } });
    items.forEach((item, index) => {
      send("response.output_item.added", { output_index: index, item });
      send("response.output_item.done", { output_index: index, item });
    });
    send("response.completed", { response: { id, usage: USAGE } });
    response.end();
  }
}

function message(text: string): object {
  return { type: "message", role: "assistant", id: `msg_${Math.random().toString(16).slice(2)}`, content: [{ type: "output_text", text }] };
}

function functionCall(step: ScriptedStep, callId: string): object {
  const namespace = step.namespace ?? RUN_TOOLS;

  return { type: "function_call", ...(namespace ? { namespace } : {}), id: `fc_${callId}`, call_id: callId, name: step.tool, arguments: JSON.stringify(step.input) };
}
