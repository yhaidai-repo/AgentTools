namespace PowerLoom.Features.Docs.CodeRules.Models;

// The global rule a promotion created (or the same active one it merged into) and what became of each repo rule, as `<repo> <id>`.
public sealed record PromotedCodeRules(string Path, string Id, IReadOnlyList<string> Retired, IReadOnlyList<string> Trimmed);
