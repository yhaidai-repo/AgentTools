import type { ToolDefinition, ToolResult } from "@agenttools/runtime";
import { evaluatedObject } from "../capture/pageScripts";

const MAX_PROBLEM = 300;

// The browser tool interface as the renderer calls it: tools by name (the run's own browser_* tools, behind the task's
// origin policy), a failure reduced to one readable line.
export class ScenarioBrowser {
  constructor(private readonly tools: ToolDefinition<any>[]) {}

  /** Runs the tool; the problem it reported, or null when it worked. */
  async run(name: string, input: Record<string, unknown>): Promise<string | null> {
    const result = await this.call(name, input);

    return result.isError ? problemOf(result) : null;
  }

  /** browser_evaluate on the page, or on the element the selector resolves to; the object the function returned. */
  async evaluate(script: string, on?: { selector: string; element: string }): Promise<Record<string, unknown> | { problem: string }> {
    const input = on ? { function: script, target: on.selector, element: on.element } : { function: script };
    const result = await this.call("browser_evaluate", input);
    const value = result.isError ? null : evaluatedObject(result.text);

    if (!value) {
      return { problem: result.isError ? problemOf(result) : "the page returned nothing readable" };
    }

    return value;
  }

  private async call(name: string, input: Record<string, unknown>): Promise<ToolResult> {
    const tool = this.tools.find((candidate) => candidate.name === name);

    if (!tool) {
      return { text: `${name} is not available in this run.`, isError: true };
    }

    try {
      return await tool.handler(input);
    } catch (error) {
      return { text: `${name} failed: ${(error as Error).message}`, isError: true };
    }
  }
}

function problemOf(result: ToolResult): string {
  const line = result.text.split(/\r?\n/).map((part) => part.trim()).find((part) => part.length > 0 && !part.startsWith("#"));

  return (line ?? "the browser tool failed").slice(0, MAX_PROBLEM);
}
