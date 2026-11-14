import type { CodeRule } from "../models/CodeRule";
import type { CodeRuleFilter } from "../models/CodeRuleFilter";

// "Applies to" is free text: these say it holds everywhere.
const GENERAL = /^(?:all|any|every\w*|general|whole|n\/a)\b/i;
const MIN_TOKEN = 2;
const LANGUAGES: Record<string, string[]> = {
  cs: ["c#", "csharp"],
  ts: ["typescript"],
  tsx: ["typescript", "react"],
  js: ["javascript"],
  py: ["python"],
  sql: ["sql", "database", "script"],
  ps1: ["powershell"],
  md: ["markdown"],
  yml: ["yaml"],
};

// The rules a category and a path leave. A path keeps the rules whose "Applies to" names its folders, its file or its
// language, and the general ones; the text is free, so this errs toward keeping a rule.
export function matchingCodeRules(rules: CodeRule[], filter: CodeRuleFilter): CodeRule[] {
  return rules.filter((rule) => inCategory(rule, filter.category) && appliesToPath(rule, filter.path));
}

function inCategory(rule: CodeRule, category: string | undefined): boolean {
  return !category || rule.category.toLowerCase() === category.trim().toLowerCase();
}

function appliesToPath(rule: CodeRule, path: string | undefined): boolean {
  if (!path) {
    return true;
  }

  const scope = rule.appliesTo.trim().toLowerCase();

  return scope === "" || GENERAL.test(scope) || pathTokens(path).some((token) => scope.includes(token));
}

function pathTokens(path: string): string[] {
  const segments = path.toLowerCase().split(/[\/]/).filter(Boolean);
  const file = segments.pop() ?? "";
  const dot = file.lastIndexOf(".");
  const extension = dot >= 0 ? file.slice(dot + 1) : "";
  const tokens = [...segments, dot >= 0 ? file.slice(0, dot) : file, extension, ...(LANGUAGES[extension] ?? [])];

  return tokens.filter((token) => token.length >= MIN_TOKEN);
}
