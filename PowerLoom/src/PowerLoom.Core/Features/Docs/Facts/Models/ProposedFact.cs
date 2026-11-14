namespace PowerLoom.Features.Docs.Facts.Models;

// The question the user answers; `Existing` when the same proposal was still waiting (a replayed call proposes nothing twice).
public sealed record ProposedFact(string ItemId, bool Existing);
