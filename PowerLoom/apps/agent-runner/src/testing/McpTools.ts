import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { CodexToolServer, type ToolDefinition } from "@agenttools/runtime";

/** The tools of one Codex run served over real MCP, and a client that calls them as Codex does (over HTTP, with the run's token). */
export class McpTools {
  private constructor(private readonly server: CodexToolServer, private readonly client: Client) {}

  static async serve(tools: ToolDefinition<any>[]): Promise<McpTools> {
    const server = await CodexToolServer.start(tools, new AbortController().signal);
    const client = new Client({ name: "repro", version: "1" });

    await client.connect(new StreamableHTTPClientTransport(new URL(server.url), { requestInit: { headers: { Authorization: `Bearer ${server.token}` } } }));

    return new McpTools(server, client);
  }

  /** The text a call comes back with. */
  async call(name: string, args: Record<string, unknown>): Promise<string> {
    const result = await this.client.callTool({ name, arguments: args });

    return (result.content as { text: string }[]).map((part) => part.text).join("\n");
  }

  async close(): Promise<void> {
    await this.client.close();
    await this.server.close();
  }
}
