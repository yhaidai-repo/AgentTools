import type { CodeRuleFile } from "../models/CodeRuleFile";
import type { CodeRuleFilter } from "../models/CodeRuleFilter";
import { matchingCodeRules } from "./codeRuleFilter";
import { renderCodeRules } from "./renderCodeRules";

/** The rules as a run's agent reads them: the repos the run has open, then the notes' own records, or a line saying
 *  there are none for what was asked. */
export function runCodeRulesText(files: CodeRuleFile[], repos: string[], filter: CodeRuleFilter): string {
  const matching = files.map((file) => ({ ...file, rules: matchingCodeRules(file.rules, filter) }));
  const openRepos = `Repos this run has open: ${repos.join(", ") || "none"}.`;

  return `${openRepos}\n\n${renderCodeRules(matching) || noRules(repos, filter)}`;
}

function noRules(repos: string[], { category, path }: CodeRuleFilter): string {
  const narrowed = [category ? `category ${category}` : "", path ? `path ${path}` : ""].filter(Boolean).join(", ");

  return `No active code rules for ${repos.join(", ") || "this run"} or the vault's global notes${narrowed ? ` (${narrowed})` : ""}.`;
}
