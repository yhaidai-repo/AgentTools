namespace PowerLoom.Features.Schedule.Models;

// A slot that stays where it is; times are UTC.
public sealed record ForecastLock(PartKey Part, DateTime StartsAt, DateTime EndsAt);
