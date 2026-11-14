namespace PowerLoom.Features.Docs.CodeRules.Models;

// A whole note after the drafts were added, and each draft's rule id.
public sealed record AppendedNote(string Text, IReadOnlyList<string> Ids);
