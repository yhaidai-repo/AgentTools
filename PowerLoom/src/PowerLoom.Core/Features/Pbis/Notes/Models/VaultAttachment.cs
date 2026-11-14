namespace PowerLoom.Features.Pbis.Notes.Models;

// A PBI's upload as its notes refer to it (without the file bytes): `Link` is a [[link]] to the file in the vault, or a line for a file not copied there.
public sealed record VaultAttachment(int Id, string FileName, string? ItemId, string? SourceUrl, string Ref, string Link);
