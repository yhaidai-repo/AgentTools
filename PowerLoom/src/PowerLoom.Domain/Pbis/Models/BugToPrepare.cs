namespace PowerLoom.Domain.Pbis.Models;

// A new bug no batch has handled at this appearance, with its parent PBI and its repro steps (Markdown). `Appearance`: how often it
// became new (the first time it was seen, then each reopening).
public sealed record BugToPrepare(int AdoId, string Vault, int ParentId, string Title, string Description, int Appearance);
