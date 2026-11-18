namespace PowerLoom.Features.Docs.CodeRules.Models;

// A note after rules were added: its path, each rule's id, and whether every one was already there (the draft only added its source).
public sealed record NoteChange(string Path, IReadOnlyList<string> Ids, bool Merged);
