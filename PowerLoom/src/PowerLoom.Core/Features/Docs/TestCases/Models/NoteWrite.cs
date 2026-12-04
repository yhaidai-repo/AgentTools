namespace PowerLoom.Features.Docs.TestCases.Models;

// A note a change writes: its text as read (null for a new note) and as it is to be.
public sealed record NoteWrite(string Path, string? Before, string After);
