namespace PowerLoom.Features.Docs.CodeRules.Models;

// One rule a review learned, as Better Review sends it: its kind (decision or lesson), the instruction, where it applies and why, the
// category section it goes under (`CategoryReason` says why a category new to the note is needed), an optional example, where it
// comes from and the quoted text it rests on. `Identity` marks the draft as published: a retried publication adds nothing again.
public sealed record CodeRuleDraftRequest(string Kind, string Rule, string AppliesTo, string Reason, string Category, string? CategoryReason, CodeRuleExampleRequest? Example, string Source, string SourceText, string? Identity);
