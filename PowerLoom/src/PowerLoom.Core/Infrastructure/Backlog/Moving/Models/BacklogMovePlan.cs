namespace PowerLoom.Infrastructure.Backlog.Moving.Models;

// Every move of a vault, decided and checked before the first one is made.
public sealed record BacklogMovePlan(IReadOnlyList<BacklogMoveStep> Steps, IReadOnlyList<BacklogMoveSkip> Skipped);
