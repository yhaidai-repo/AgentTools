namespace PowerLoom.Features.Docs.CodeRules.Models;

// A `### <ID> <instruction>` record of a note: its text as written (heading included) and the section it sits in ("General" before any).
public sealed record CodeRuleRecord(string Id, string Title, string Category, string AppliesTo, bool Active, string Text);
