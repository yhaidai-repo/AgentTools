namespace PowerLoom.Infrastructure.Backlog.Moving.Models;

// What a run did in one vault: nothing to move on a run after the first.
public sealed record BacklogMoveReport(string Vault, int Moved, IReadOnlyList<BacklogMoveSkip> Skipped);
