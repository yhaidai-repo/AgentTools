namespace PowerLoom.Features.Docs.CodeRules.Models;

// A `## <Category>` section of a note: from its heading to the next section's, or the end of the note.
public sealed record CodeRuleSection(string Category, int Start, int End);
