namespace PowerLoom.Features.Docs.CodeRules.Models;

// Repo rules that hold for every repo become one new global rule: its own wording, the repo rules' sources merged (`Source` adds one).
public sealed record PromoteCodeRulesRequest(string Category, string Rule, string AppliesTo, string Why, string? Source, CodeRuleExampleRequest? Example, IReadOnlyList<PromotedRepoRule> Rules);
