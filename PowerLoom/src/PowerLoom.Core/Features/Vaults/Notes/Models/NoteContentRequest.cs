namespace PowerLoom.Features.Vaults.Notes.Models;

// The whole text of a note. `CreateOnly`: an existing note with other text is a conflict, nothing is overwritten.
public sealed record NoteContentRequest(string Path, string Content, bool CreateOnly = false);
