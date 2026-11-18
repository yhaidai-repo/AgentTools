namespace PowerLoom.Features.Docs.CodeRules.Models;

// One rule a person or a chat adds to a note: the repo's (`Scope` repo, `Repo` its name) or the vault's global one (`Scope` global, no repo).
// The optional example is the Do (and Don't) a reader follows.
public sealed record AddCodeRuleRequest(string Scope, string? Repo, string Category, string Rule, string AppliesTo, string Why, string Source, CodeRuleExampleRequest? Example);
