import type { PromoteCandidate } from "@/models/PromoteCandidate";
import type { PromoteRuleRef } from "@/models/PromoteRuleRef";

export interface PartChoice {
  keepsPart: boolean;
  repoPart: string;
}

interface GlobalWording {
  rule: string;
  appliesTo: string;
  why: string;
  category: string;
}

export function promoteKeyOf(rule: PromoteCandidate): string {
  return `${rule.repo} ${rule.id}`;
}

export function promoteChoicesOf(rules: PromoteCandidate[]): Record<string, PartChoice> {
  return Object.fromEntries(rules.map((rule) => [promoteKeyOf(rule), { keepsPart: false, repoPart: "" }]));
}

export function isPromoteComplete(wording: GlobalWording, rules: PromoteCandidate[], choices: Record<string, PartChoice>): boolean {
  const hasWording = [wording.rule, wording.appliesTo, wording.why, wording.category].every((text) => text.trim() !== "");

  return hasWording && rules.every((rule) => hasPartWhenKept(choices[promoteKeyOf(rule)]));
}

export function promoteRefsOf(rules: PromoteCandidate[], choices: Record<string, PartChoice>): PromoteRuleRef[] {
  return rules.map((rule) => ({ repo: rule.repo, id: rule.id, repoPart: repoPartOf(choices[promoteKeyOf(rule)]) }));
}

function hasPartWhenKept(choice: PartChoice): boolean {
  return !choice.keepsPart || choice.repoPart.trim() !== "";
}

function repoPartOf(choice: PartChoice): string | null {
  return choice.keepsPart ? choice.repoPart.trim() : null;
}
