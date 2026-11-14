import { z } from "zod";
import type { Command } from "../models/Command";
import type { CodeRuleFile } from "../models/CodeRuleFile";
import type { CodeRulesRead } from "../models/CodeRulesRead";
import { matchingCodeRules } from "../codeRules/codeRuleFilter";
import { codeRuleFilesOf } from "./codeRuleFiles";
import { vaultInput } from "./inputs";

type ReadCodeRulesInput = { vault: string; repos: string[]; category?: string; path?: string };

// The same read the agents' read_code_rules does, for a chat: before planning, coding or reviewing in a repo, read its rules.
export const readCodeRulesCommand: Command<ReadCodeRulesInput, CodeRulesRead> = {
  name: "codeRules.read",
  effect: "read",
  description: "Read the vault's active code rules for repos: each repo's rules (code-rules/<repo>.md, RV-nnn) and the vault's global ones (code-rules/global.md, GR-nnn), grouped by category, each with what it applies to and its Do / Don't example when it has one. Read them before planning, coding or reviewing in those repos. Narrow by category (e.g. Naming) or by a file path (the rules naming its folder, file or language, and the general ones). Changes nothing.",
  input: z.object({
    vault: vaultInput,
    repos: z.array(z.string().trim().min(1)).default([]).describe("The repos (list_repos names); leave out for the global rules only"),
    category: z.string().trim().min(1).optional().describe("Only this category, e.g. Data access"),
    path: z.string().trim().min(1).optional().describe("Only the rules for this file: its folders, file name or language, plus the general ones"),
  }),
  async run(context, input) {
    const files = await codeRuleFilesOf(context, input.vault, input.repos);

    return files.ok ? { ok: true, value: readOf(files.value, input) } : files;
  },
};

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
