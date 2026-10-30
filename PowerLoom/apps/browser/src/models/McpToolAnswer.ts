// The text of a tool call the service made itself in the case's MCP session.
export interface McpToolAnswer {
  text: string;
  isError: boolean;
}
