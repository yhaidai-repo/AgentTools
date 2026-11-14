import type { CodeRule } from "../models/CodeRule";
import type { CodeRuleFile } from "../models/CodeRuleFile";

// The active rules of the notes as an agent reads them: per note, per category, each record as written.
export function renderCodeRules(files: CodeRuleFile[]): string {
  return files.flatMap(renderFile).join("\n\n");
}

function renderFile(file: CodeRuleFile): string[] {
  const active = file.rules.filter((rule) => rule.active);

  if (active.length === 0) {
    return [];
  }

  const label = file.repo === null ? "Global rules, every repo of the vault" : `Rules of ${file.repo}`;
  const categories = [...new Set(active.map((rule) => rule.category))];

  return [`# ${label} (${file.path})`, ...categories.map((category) => renderCategory(category, active))];
}

function renderCategory(category: string, rules: CodeRule[]): string {
  return [`## ${category}`, ...rules.filter((rule) => rule.category === category).map((rule) => rule.text)].join("\n\n");
}
