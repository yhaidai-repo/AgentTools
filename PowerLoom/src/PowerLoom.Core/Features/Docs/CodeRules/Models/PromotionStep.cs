namespace PowerLoom.Features.Docs.CodeRules.Models;

// One repo rule of a promotion as its note holds it now: its record, and whether an earlier, interrupted promotion to the same global
// rule already did its part (retired as replaced by it, or trimmed to its repo part), so a retry skips it.
public sealed record PromotionStep(PromotedRepoRule Rule, CodeRuleRecord Record, bool Done);
