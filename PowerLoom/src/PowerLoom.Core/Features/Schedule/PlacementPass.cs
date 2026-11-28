using NodaTime;
using PowerLoom.Features.GoogleCalendar.Models;
using PowerLoom.Features.Pbis.Notes.Models;
using PowerLoom.Features.Schedule.Models;

namespace PowerLoom.Features.Schedule;

// One run over the items with one set of durations: each item's stages one after another, the agent's part of a stage
// before the user's. Locked slots are taken first and count toward their part.
internal sealed class PlacementPass
{
    private readonly DurationFactors _factors;
    private readonly AgentLanes _agents;
    private readonly UserCalendar _user;
    private readonly ILookup<PartKey, Interval> _locks;
    private readonly Instant _now;
    private readonly Dictionary<PartKey, List<PlacedTime>> _parts = [];

    private PlacementPass(ForecastInput input, DurationFactors factors, Instant now)
    {
        _factors = factors;
        _now = now;
        _agents = new AgentLanes(input.Lanes);
        _user = new UserCalendar(new WorkingTime(input.WorkHours));
        _locks = input.Locks.ToLookup(slot => slot.Part, TimeOf);
        BlockLocks();
        BlockUserBusy(input.UserBusy);
    }

    private Instant Horizon => _now + DurationFactors.Horizon;

    // The times every part takes; null when the work does not fit within the planning horizon.
    public static IReadOnlyDictionary<PartKey, List<PlacedTime>>? Run(ForecastInput input, IReadOnlyList<ForecastItem> ordered, DurationFactors factors, Instant now)
    {
        var pass = new PlacementPass(input, factors, now);

        return ordered.All(pass.TryPlaceItem) ? pass._parts : null;
    }

    private static Interval TimeOf(ForecastLock slot) => new(Instant.FromDateTimeUtc(slot.StartsAt), Instant.FromDateTimeUtc(slot.EndsAt));

    private void BlockLocks()
    {
        foreach (var part in _locks)
            BlockLocksOf(part);
    }

    private void BlockLocksOf(IGrouping<PartKey, Interval> part)
    {
        Action<Interval> block = part.Key.Kind == SlotKinds.Agent ? _agents.Block : _user.Block;

        foreach (var time in part)
            block(time);
    }

    private void BlockUserBusy(IReadOnlyList<BusyTime> times)
    {
        foreach (var time in times)
            _user.Block(new Interval(Instant.FromDateTimeOffset(time.Start), Instant.FromDateTimeOffset(time.End)));
    }

    private bool TryPlaceItem(ForecastItem item)
    {
        Instant? ready = _now;

        foreach (var stage in RemainingStages.Of(item))
            ready = ready is { } from ? PlaceStage(item.Key, stage, from) : null;

        return ready is not null;
    }

    // When the stage ends; null when it does not fit.
    private Instant? PlaceStage(ItemKey item, EstimateStage stage, Instant ready)
    {
        var agentEnd = PlaceAgentPart(new PartKey(item, stage.Stage, SlotKinds.Agent), _factors.Agent(stage.Stage, stage.AgentHours), ready);

        return agentEnd is { } from ? PlaceUserPart(new PartKey(item, stage.Stage, SlotKinds.User), _factors.User(stage.UserHours), from) : null;
    }

    private Instant? PlaceAgentPart(PartKey part, Duration work, Instant ready)
    {
        var left = LeftToPlace(part, work);
        IReadOnlyList<Interval> placed = left > Duration.Zero ? [_agents.Place(ready, left)] : [];

        if (placed.Any(time => time.End > Horizon))
            return null;

        return Record(part, placed, ready);
    }

    private Instant? PlaceUserPart(PartKey part, Duration work, Instant ready)
    {
        var left = LeftToPlace(part, work);
        var placed = left > Duration.Zero ? _user.Place(ready, left, Horizon) : [];

        return placed is null ? null : Record(part, placed, ready);
    }

    private Duration LeftToPlace(PartKey part, Duration work) => _locks[part].Aggregate(work, (left, time) => left - time.Duration);

    // Keeps the part's locked and placed times and returns when it is over, never before `ready`.
    private Instant Record(PartKey part, IReadOnlyList<Interval> placed, Instant ready)
    {
        var times = _locks[part].Select(time => new PlacedTime(time, Locked: true))
            .Concat(placed.Select(time => new PlacedTime(time, Locked: false)))
            .ToList();

        if (times.Count == 0)
            return ready;

        _parts[part] = times;

        return Instant.Max(ready, times.Max(placedTime => placedTime.Time.End));
    }
}
