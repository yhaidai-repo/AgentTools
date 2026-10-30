// Where an MCP client reaches a case's Playwright MCP: the browser service's proxy, with its token.
export interface McpEndpoint {
  url: string;
  headers: Record<string, string>;
}
