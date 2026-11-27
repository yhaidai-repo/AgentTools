using NodaTime;

namespace PowerLoom.Features.Schedule;

// The parallel agent runs. Agents work at any time, in one unbroken stretch.
internal sealed class AgentLanes(int count)
{
    private readonly List<Lane> _lanes = Enumerable.Range(0, count).Select(_ => new Lane()).ToList();

    // A locked slot takes a lane free for it; with more locks than lanes at one time it still has to block one.
    public void Block(Interval time)
    {
        var lane = _lanes.FirstOrDefault(candidate => candidate.IsFree(time)) ?? _lanes[0];

        lane.Block(time);
    }

    // The earliest start on any lane from `ready` on; the first lane wins a tie.
    public Interval Place(Instant ready, Duration duration)
    {
        var earliest = _lanes
            .Select(lane => (Lane: lane, Start: StartOn(lane, ready, duration)))
            .MinBy(candidate => candidate.Start);
        var time = new Interval(earliest.Start, earliest.Start + duration);

        earliest.Lane.Block(time);

        return time;
    }

    private static Instant StartOn(Lane lane, Instant ready, Duration duration) => lane.FreeBetween(ready, Instant.MaxValue).First(gap => gap.Duration >= duration).Start;
}
