using NodaTime;

namespace PowerLoom.Features.Schedule.Models;

internal sealed record PlacedTime(Interval Time, bool Locked);
