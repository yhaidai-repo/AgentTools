import { z } from "zod";
import type { Action } from "../models/Action";
import type { ActionContext } from "../models/ActionContext";
import type { CodeRuleFile } from "../models/CodeRuleFile";
import type { CodeRulesRead } from "../models/CodeRulesRead";
import { STARTER_CODE_RULE_CATEGORIES } from "../codeRules/codeRuleCategories";
import { matchingCodeRules } from "../codeRules/codeRuleFilter";
import { runCodeRulesText } from "../codeRules/runCodeRulesText";
import { codeRuleFilesOf } from "./codeRuleFiles";
import { vaultInput } from "./inputs";

type ReadCodeRulesInput = { vault?: string; repos?: string[]; category?: string; path?: string };

const categoryInput = z.string().trim().min(1).optional().describe("Only this category, e.g. Data access");
const pathInput = z.string().trim().min(1).optional().describe("Only the rules for this file: its folders, file name or language, plus the general ones");

// Before planning, coding or reviewing in a repo, read its rules. A run's agent names neither the vault nor the repos: it
// reads the vault whose docs its run reads and the repos the run opened.
export const readCodeRulesAction: Action<ReadCodeRulesInput, CodeRulesRead> = {
  name: "codeRules.read",
  effect: "read",
  description: "Read the vault's active code rules for repos: each repo's rules (code-rules/<repo>.md, RV-nnn) and the vault's global ones (code-rules/global.md, GR-nnn), grouped by category, each with what it applies to and its Do / Don't example when it has one. Read them before planning, coding or reviewing in those repos. Narrow by category (e.g. Naming) or by a file path (the rules naming its folder, file or language, and the general ones). Changes nothing.",
  input: z.object({
    vault: vaultInput,
    repos: z.array(z.string().trim().min(1)).default([]).describe("The repos (list_repos names); leave out for the global rules only"),
    category: categoryInput,
    path: pathInput,
  }),
  inRun: {
    description: `Read the team's active code rules for the repos this run opened and the vault's global ones, grouped by category, each with what it applies to and its Do / Don't example. Read them before you plan, code or review, and follow them. Narrow by category (${STARTER_CODE_RULE_CATEGORIES.slice(0, 3).join(", ")}, …) or by the path of a file you are about to change.`,
    input: z.object({ category: categoryInput, path: pathInput }),
  },
  async run(context, input) {
    const repos = input.repos ?? context.callingRun?.openedRepos() ?? [];
    const files = await codeRuleFilesOf(context, (input.vault ?? context.sessionVault)!, repos);

    return files.ok ? { ok: true, value: answerOf(context, files.value, repos, input) } : files;
  },
};

// A run's agent also gets the rules as text, which its tool answers with.
function answerOf(context: ActionContext, files: CodeRuleFile[], repos: string[], input: ReadCodeRulesInput): CodeRulesRead {
  const read = readOf(files, input);

  return context.callingRun ? { ...read, text: runCodeRulesText(files, repos, input) } : read;
}

function readOf(files: CodeRuleFile[], input: ReadCodeRulesInput): CodeRulesRead {
  const rules = files.flatMap((file) => matchingCodeRules(file.rules.filter((rule) => rule.active), input).map((rule) => ({
    id: rule.id,
    scope: rule.scope,
    category: rule.category,
    kind: rule.kind,
    title: rule.title,
    appliesTo: rule.appliesTo,
    example: rule.example,
    repo: file.repo,
    path: file.path,
    text: rule.text,
  })));

  return { paths: files.map((file) => file.path), rules };
}
