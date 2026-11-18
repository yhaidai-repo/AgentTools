// The vault's code rules notes (`code-rules/<repo>.md`, `code-rules/global.md`), read here (PowerLoom's API writes them): parsing, the same-rule match the duplicate guard uses, conflict candidates and the coding skill's coverage,
// shared by Better Review's tools, `read_code_rules` and `codeRules.check`.
export { STARTER_CODE_RULE_CATEGORIES } from "./codeRuleCategories";
export { GENERAL_CATEGORY, GLOBAL_CODE_RULES_PATH, codeRulesPath, parseCodeRules, scopeOfId } from "./codeRuleRegister";
export { scanLines } from "./codeRuleLines";
export { parseCodeRuleExample } from "./codeRuleExample";
export { matchingCodeRules } from "./codeRuleFilter";
export { readCodeRuleFiles } from "./readCodeRules";
export type { ReadNote } from "../models/ReadNote";
export { renderCodeRules } from "./renderCodeRules";
export { findSameCodeRule, findSimilarCodeRule, repeatedGlobalRules, sameRuleGroups } from "./sameCodeRule";
export { conflictsWith, codeRuleConflicts, ruleStatement } from "./codeRuleConflicts";
export { citedRuleIds, skillRuleCoverage, skillStatements } from "./skillRuleCoverage";
export type { CodeRule } from "../models/CodeRule";
export type { CodeRuleExample } from "../models/CodeRuleExample";
export type { CodeRuleFile } from "../models/CodeRuleFile";
export type { CodeRuleFilter } from "../models/CodeRuleFilter";
export type { CodeRuleKind } from "../models/CodeRuleKind";
export type { CodeRuleLine } from "../models/CodeRuleLine";
export type { CodeRuleScope } from "../models/CodeRuleScope";
export type { CodeRuleWording } from "../models/CodeRuleWording";
export type { RuleStatement } from "../models/RuleStatement";
export type { CodeRuleConflict } from "../models/CodeRuleConflict";
export type { SkillRuleCoverage } from "../models/SkillRuleCoverage";
export type { CodeRulesCheck } from "../models/CodeRulesCheck";
export type { GlobalRepeat } from "../models/GlobalRepeat";
