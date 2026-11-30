import type { ToolDefinition } from "@agenttools/runtime";
import type { AgentCapabilities } from "@agenttools/runtime";

// A block `{{#needs a b}}…{{/needs}}` in a prompt or the framework is kept only when the run has every name listed: a tool
// by its name, a built-in capability as `@shell`, `@editCode`, `@readCode` or `@subAgents`. Tools come from the agent's
// Config, so no prompt claims one the Config does not grant (live failure reports: agents told to use `sandbox_open` or
// `open_repo` without them). A name that starts with `?` is a situation of the run, not a grant (`?executionFlow`: its first message holds the
// flow's block): a block that needs one the run is not in is dropped without a word about what the run is missing. The blocks do not nest.
const NEEDS_BLOCK = /\{\{#needs\s+([^}]+?)\s*\}\}([\s\S]*?)\{\{\/needs\}\}/g;

const CAPABILITY_LABELS: Record<string, string> = {
  "@shell": "the shell (Bash)",
  "@editCode": "editing files (Edit, Write)",
  "@readCode": "reading files (Read, Grep, Glob)",
  "@subAgents": "sub-agents (Agent)",
};

export interface GrantedPrompt {
  text: string;
  /** What the dropped blocks needed and the run lacks, in the order met, once each. */
  missing: string[];
}

/** The names a prompt block can ask for: the run's tools and the built-in capabilities switched on. */
export function grantedNames(tools: ToolDefinition<any>[], capabilities: AgentCapabilities, situations: readonly string[] = []): Set<string> {
  const names = new Set([...tools.map((tool) => tool.name), ...situations.map((situation) => `?${situation}`)]);

  for (const key of ["shell", "editCode", "readCode", "subAgents"] as const) {
    if (capabilities[key] === true) {
      names.add(`@${key}`);
    }
  }

  return names;
}

export function renderGrantedBlocks(text: string, granted: ReadonlySet<string>): GrantedPrompt {
  const missing: string[] = [];
  const rendered = text.replace(NEEDS_BLOCK, (_block, needs: string, body: string) => {
    const lacking = needs.split(/\s+/).filter((name) => !granted.has(name));

    missing.push(...lacking.filter((name) => !name.startsWith("?")));

    return lacking.length === 0 ? body : "";
  });

  return { text: missing.length === 0 ? rendered : collapseBlankLines(rendered), missing: [...new Set(missing)] };
}

/** The prompt with the blocks the run cannot use left out, and one section saying what it does not have and how to report it. */
export function grantedPrompt(text: string, granted: ReadonlySet<string>): string {
  const { text: rendered, missing } = renderGrantedBlocks(text, granted);

  return missing.length === 0 ? rendered : `${rendered.trimEnd()}\n\n${notGrantedSection(missing)}`;
}

export function notGrantedSection(missing: string[]): string {
  const names = missing.map((name) => CAPABILITY_LABELS[name] ?? `\`${name}\``).join(", ");

  return [
    "## Not in this run",
    `Your Config does not give you: ${names}. Do not look for them and do not work around it.`,
    "If the task needs one, say so in your result as a limitation (what you could not do and what the Config must grant) and give the status the rest of your work supports. It is not a failure: do not call `failure_report` for it.",
  ].join("\n");
}

function collapseBlankLines(text: string): string {
  return text.replace(/(\r?\n){3,}/g, "\n\n");
}
