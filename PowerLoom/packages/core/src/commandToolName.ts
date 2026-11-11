// MCP tool names allow no dot: a command `ref.read` is the tool `ref_read`.
export function commandToolName(commandName: string): string {
  return commandName.replace(/\./g, "_");
}
