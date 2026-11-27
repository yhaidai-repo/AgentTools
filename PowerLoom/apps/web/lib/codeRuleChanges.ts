import type { PromotedCodeRules } from "@powerloom/core";
import type { PromoteRulesRequest } from "@/models/PromoteRulesRequest";
import type { RetireRuleRequest } from "@/models/RetireRuleRequest";

export function retireInputOf(vault: string, request: RetireRuleRequest) {
  return {
    vault,
    ...(request.repo === null ? {} : { repo: request.repo }),
    id: request.id,
    reason: request.reason,
    ...(request.replacedBy === null ? {} : { replacedBy: request.replacedBy }),
  };
}

export function promoteInputOf(vault: string, request: PromoteRulesRequest) {
  return {
    vault,
    category: request.category,
    rule: request.rule,
    appliesTo: request.appliesTo,
    why: request.why,
    rules: request.rules.map((rule) => ({
      repo: rule.repo,
      id: rule.id,
      ...(rule.repoPart === null ? {} : { repoPart: rule.repoPart }),
    })),
  };
}

export function retiredMessage(id: string): string {
  return `${id} retired.`;
}

export function promotedMessage(promoted: Pick<PromotedCodeRules, "id" | "retired" | "trimmed">): string {
  const parts = [`${promoted.id} added to the global rules`];

  if (promoted.retired.length > 0) {
    parts.push(`retired: ${promoted.retired.join(", ")}`);
  }

  if (promoted.trimmed.length > 0) {
    parts.push(`trimmed: ${promoted.trimmed.join(", ")}`);
  }

  return `${parts.join("; ")}.`;
}
