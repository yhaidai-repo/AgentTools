namespace PowerLoom.Features.Docs.CodeRules.Models;

// Rules to add to one note of a vault: the repo's (`Scope` repo, `Repo` its name) or the vault's global one (`Scope` global, no repo).
public sealed record AppendCodeRulesRequest(string Scope, string? Repo, IReadOnlyList<CodeRuleDraftRequest> Rules);
