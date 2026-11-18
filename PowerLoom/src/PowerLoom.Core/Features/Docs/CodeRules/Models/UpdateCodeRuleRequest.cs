namespace PowerLoom.Features.Docs.CodeRules.Models;

// A change to one rule of a note: what is sent replaces the rule's instruction, applies-to, why or example, what is left out stays.
// `Repo` names the repo's note for an `RV-nnn` rule and is left out for a `GR-nnn` one; `ChangeReason` goes on the status line.
public sealed record UpdateCodeRuleRequest(string? Repo, string Id, string? Rule, string? AppliesTo, string? Why, CodeRuleExampleRequest? Example, string ChangeReason);
