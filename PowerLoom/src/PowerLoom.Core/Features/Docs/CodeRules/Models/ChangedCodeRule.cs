namespace PowerLoom.Features.Docs.CodeRules.Models;

// The note and rule a change touched, and what happened: added, merged (the same rule was there, its source was added), updated or retired.
public sealed record ChangedCodeRule(string Path, string Id, string Change);
