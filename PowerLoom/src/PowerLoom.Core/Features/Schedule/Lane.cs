using NodaTime;

namespace PowerLoom.Features.Schedule;

// One worker's calendar (an agent run slot, or the user): the stretches already taken.
internal sealed class Lane
{
    private readonly List<Interval> _busy = [];

    public void Block(Interval time)
    {
        var after = _busy.FindIndex(busy => busy.Start > time.Start);

        _busy.Insert(after < 0 ? _busy.Count : after, time);
    }

    public bool IsFree(Interval time) => _busy.All(busy => busy.End <= time.Start || busy.Start >= time.End);

    // The free stretches inside [from, until); locked slots may overlap each other.
    public IEnumerable<Interval> FreeBetween(Instant from, Instant until)
    {
        var cursor = from;

        foreach (var busy in _busy.Where(busy => busy.End > from && busy.Start < until))
        {
            if (busy.Start > cursor)
                yield return new Interval(cursor, busy.Start);

            cursor = Instant.Max(cursor, busy.End);
        }

        if (cursor < until)
            yield return new Interval(cursor, until);
    }
}
