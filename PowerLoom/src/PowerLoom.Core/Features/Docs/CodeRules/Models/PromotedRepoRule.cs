namespace PowerLoom.Features.Docs.CodeRules.Models;

// One repo rule that moves to the global note. The repo's copy is retired as replaced by the new global rule, or, when `RepoPart` is
// sent, trimmed to that instruction: the part that holds for this repo only.
public sealed record PromotedRepoRule(string Repo, string Id, string? RepoPart);
