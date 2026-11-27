// MCP tool names allow no dot: a command `ref.read` is the tool `ref_read`.
export function actionToolName(commandName: string): string {
  return commandName.replace(/\./g, "_");
}
