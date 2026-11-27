using NodaTime;

namespace PowerLoom.Features.Schedule;

// The user's one lane: work goes into free working hours, split into chunks.
internal sealed class UserCalendar(WorkingTime workingTime)
{
    public static readonly Duration MinimumChunk = Duration.FromMinutes(30);

    private readonly Lane _lane = new();

    public void Block(Interval time) => _lane.Block(time);

    // The chunks the work takes from `ready` on; null when it does not fit before `until`.
    public IReadOnlyList<Interval>? Place(Instant ready, Duration work, Instant until)
    {
        var chunks = new List<Interval>();
        var left = AtLeastOneChunk(work);
        using var free = FreeChunkTimes(ready, until).GetEnumerator();

        while (left > Duration.Zero && free.MoveNext())
        {
            var chunk = new Interval(free.Current.Start, free.Current.Start + Duration.Min(left, free.Current.Duration));

            chunks.Add(chunk);
            left = LeftAfter(left, chunk);
        }

        if (left > Duration.Zero)
            return null;

        chunks.ForEach(_lane.Block);

        return chunks;
    }

    private IEnumerable<Interval> FreeChunkTimes(Instant from, Instant until)
    {
        return workingTime.Between(from, until)
            .SelectMany(window => _lane.FreeBetween(window.Start, window.End))
            .Where(gap => gap.Duration >= MinimumChunk);
    }

    private static Duration LeftAfter(Duration left, Interval chunk)
    {
        var rest = left - chunk.Duration;

        return rest == Duration.Zero ? rest : AtLeastOneChunk(rest);
    }

    private static Duration AtLeastOneChunk(Duration work) => Duration.Max(work, MinimumChunk);
}
