import type { CodeRuleFile } from "../models/CodeRuleFile";
import type { CodeRuleScope } from "../models/CodeRuleScope";
import type { ReadNote } from "../models/ReadNote";
import { GLOBAL_CODE_RULES_PATH, codeRulesPath, parseCodeRules } from "./codeRuleRegister";

// The code rules notes that exist for these repos, then the vault's global one: what a run or a chat reads before it
// plans, codes or reviews. A repo without a note, or a vault without a global one, adds nothing. A rule's scope is its note's.
export async function readCodeRuleFiles(read: ReadNote, repoNames: string[]): Promise<CodeRuleFile[]> {
  const repos = [...new Map(repoNames.map((name) => [codeRulesPath(name), name])).entries()];
  const files = await Promise.all([...repos.map(([path, name]) => fileOf(read, path, name, "repo")), fileOf(read, GLOBAL_CODE_RULES_PATH, null, "global")]);

  return files.filter((file): file is CodeRuleFile => file !== null);
}

async function fileOf(read: ReadNote, path: string, repo: string | null, scope: CodeRuleScope): Promise<CodeRuleFile | null> {
  const text = await read(path);

  return text === null ? null : { path, repo, rules: parseCodeRules(text, scope) };
}
