namespace PowerLoom.Features.Docs.CodeRules.Models;

// A rule taken out of use, with the reason. `ReplacedBy` is the id of the rule that now says it; left out, the rule is marked
// `[RESOLVED]` (what it guarded against no longer applies).
public sealed record RetireCodeRuleRequest(string? Repo, string Id, string Reason, string? ReplacedBy);
