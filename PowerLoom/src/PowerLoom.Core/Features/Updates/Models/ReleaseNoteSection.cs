namespace PowerLoom.Features.Updates.Models;

// One dated section of RELEASE-NOTES.md that this PowerLoom doesn't run yet: its heading (a date, optionally with a title)
// and the user-facing points under it.
public sealed record ReleaseNoteSection(string Heading, IReadOnlyList<string> Items);
