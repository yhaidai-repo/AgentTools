namespace PowerLoom.Features.Vaults.Notes.Models;

// `Changed` is false when the vault already was as asked (a repeated call), so nothing was written.
public sealed record NoteChanged(bool Changed);
