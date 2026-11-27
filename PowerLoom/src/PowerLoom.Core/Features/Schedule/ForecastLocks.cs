using PowerLoom.Contracts;
using PowerLoom.Features.Schedule.Models;

namespace PowerLoom.Features.Schedule;

// The locks a forecast keeps: the saved locked slots, replaced part by part by the requested ones. A lock that ended before
// now, or whose stage is no longer ahead, is dropped; asking to lock such a stage is refused.
public static class ForecastLocks
{
    public static Outcome<IReadOnlyList<ForecastLock>> Effective(
        IReadOnlyList<PlannedSlot> saved, IReadOnlyList<SlotLock> requested, IReadOnlyList<ForecastItem> items, DateTime now)
    {
        var ahead = StagesAheadOf(items);
        var asked = requested.Select(LockOf).Distinct().ToList();
        var refused = asked.FirstOrDefault(slot => !ahead.Contains((slot.Part.Item, slot.Part.Stage)));

        if (refused is not null)
            return Outcome<IReadOnlyList<ForecastLock>>.Failure(Problem.Invalid(NothingToLock(refused.Part)));

        var replaced = asked.Select(slot => slot.Part).ToHashSet();
        var kept = saved.Where(slot => slot.Locked).Select(LockOf)
            .Where(slot => !replaced.Contains(slot.Part))
            .Concat(asked)
            .Where(slot => slot.EndsAt > now && ahead.Contains((slot.Part.Item, slot.Part.Stage)))
            .ToList();

        return Outcome<IReadOnlyList<ForecastLock>>.Success(kept);
    }

    private static HashSet<(ItemKey, string)> StagesAheadOf(IReadOnlyList<ForecastItem> items)
    {
        return items.SelectMany(item => RemainingStages.Of(item).Select(stage => (item.Key, stage.Stage))).ToHashSet();
    }

    private static string NothingToLock(PartKey part)
    {
        var item = part.Item.PbiId is { } id ? $"PBI-{id}" : part.Item.TaskId;

        return $"Nothing to lock: the {part.Stage} stage of {item} is not ahead in the forecast.";
    }

    private static ForecastLock LockOf(PlannedSlot slot) => new(new PartKey(new ItemKey(slot.PbiId, slot.TaskId), slot.Stage, slot.Kind), slot.StartsAt, slot.EndsAt);

    private static ForecastLock LockOf(SlotLock slot)
    {
        var part = new PartKey(new ItemKey(slot.PbiId, slot.TaskId), slot.Stage, slot.Kind);

        return new ForecastLock(part, ForecastRequestRules.ToWholeMinute(slot.StartsAt), ForecastRequestRules.ToWholeMinute(slot.EndsAt));
    }
}
