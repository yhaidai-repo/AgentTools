namespace PowerLoom.Features.Schedule.Models;

// A stretch of time for one part of a stage (the user's part may take several). StartsAt and EndsAt come from the typical
// durations; BoundStartsAt and BoundEndsAt are the whole part's start and end when every duration takes its bound. UTC.
public sealed record PlannedSlot(
    int? PbiId,
    string? TaskId,
    string Stage,
    string Kind,
    DateTime StartsAt,
    DateTime EndsAt,
    DateTime BoundStartsAt,
    DateTime BoundEndsAt,
    bool Locked);
