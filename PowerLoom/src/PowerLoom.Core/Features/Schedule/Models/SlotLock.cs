namespace PowerLoom.Features.Schedule.Models;

// A slot the caller wants to keep where it is: it replaces the saved locks of the same item, stage and kind.
public sealed record SlotLock(int? PbiId, string? TaskId, string Stage, string Kind, DateTimeOffset StartsAt, DateTimeOffset EndsAt);
