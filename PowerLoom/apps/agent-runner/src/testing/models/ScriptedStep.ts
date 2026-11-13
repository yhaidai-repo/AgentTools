/** One scripted step of the model: a call of a tool of the run's MCP server (`Read`, `Bash`, …; its namespace is `mcp__agent`), or, with `namespace: ""`, of a tool
 *  by its plain name. `before` runs first, while the model "thinks": what the sandbox's commands would have done in the meantime. */
export interface ScriptedStep {
  tool: string;
  input: Record<string, unknown>;
  namespace?: string;
  before?: () => Promise<void> | void;
}
