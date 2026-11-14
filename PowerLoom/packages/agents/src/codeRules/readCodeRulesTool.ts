import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { AgentDefinition } from "@agenttools/config";
import { defineTool, type ToolDefinition } from "@agenttools/runtime";
import { matchingCodeRules, readCodeRuleFiles, renderCodeRules, STARTER_CODE_RULE_CATEGORIES } from "@powerloom/core";
import { z } from "zod";

export const READ_CODE_RULES_INTEGRATION = "readCodeRules";

// `read_code_rules` for an agent with the grant switched on in its Config: on by default for Better Review, planning and
// implementation (user decision 2026-11-14), and any other agent may be given it there. It reads the run's vault: the
// notes of the repos the run opened and the vault's global one, active rules only.
export function createReadCodeRulesTools(agent: AgentDefinition, docsRoot: string, repoNames: string[]): ToolDefinition<any>[] {
  return agent.capabilities.integrations?.[READ_CODE_RULES_INTEGRATION] === true ? [readCodeRulesTool(docsRoot, repoNames)] : [];
}

function readCodeRulesTool(docsRoot: string, repoNames: string[]) {
  return defineTool({
    name: "read_code_rules",
    annotations: { readOnly: true },
    description: `Read the team's active code rules for this run's repos (${repoNames.join(", ") || "none opened"}) and the vault's global ones, grouped by category, each with what it applies to and its Do / Don't example. Read them before you plan, code or review, and follow them. Narrow by category (${STARTER_CODE_RULE_CATEGORIES.slice(0, 3).join(", ")}, …) or by the path of a file you are about to change.`,
    input: {
      category: z.string().trim().min(1).optional().describe("Only this category, e.g. Data access"),
      path: z.string().trim().min(1).optional().describe("Only the rules for this file: those naming its folders, file name or language, plus the general ones"),
    },
    handler: async ({ category, path }) => {
      const files = await readCodeRuleFiles((note) => readFile(join(docsRoot, note), "utf8").catch(() => null), repoNames);
      const filtered = files.map((file) => ({ ...file, rules: matchingCodeRules(file.rules, { category, path }) }));
      const text = renderCodeRules(filtered);

      return { text: text || noRules(repoNames, category, path) };
    },
  });
}

function noRules(repoNames: string[], category: string | undefined, path: string | undefined): string {
  const narrowed = [category ? `category ${category}` : "", path ? `path ${path}` : ""].filter(Boolean).join(", ");

  return `No active code rules for ${repoNames.join(", ") || "this run"} or the vault's global notes${narrowed ? ` (${narrowed})` : ""}.`;
}
