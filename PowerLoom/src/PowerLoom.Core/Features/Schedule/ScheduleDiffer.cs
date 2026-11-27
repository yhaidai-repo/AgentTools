using PowerLoom.Features.Schedule.Models;

namespace PowerLoom.Features.Schedule;

public static class ScheduleDiffer
{
    public static ScheduleDiff Between(SavedWorkSchedule saved, Forecast forecast)
    {
        var added = forecast.Slots.Except(saved.Slots).ToList();
        var removed = saved.Slots.Except(forecast.Slots).ToList();

        return new ScheduleDiff(added, removed, ChangedItems(saved.Items, forecast.Items));
    }

    private static List<ItemChange> ChangedItems(IReadOnlyList<ItemDates> saved, IReadOnlyList<ItemDates> forecast)
    {
        var before = saved.ToDictionary(KeyOf);
        var after = forecast.ToDictionary(KeyOf);

        return before.Keys.Union(after.Keys)
            .Select(key => new ItemChange(key.PbiId, key.TaskId, before.GetValueOrDefault(key), after.GetValueOrDefault(key)))
            .Where(change => change.Saved != change.Forecast)
            .OrderBy(change => change.PbiId)
            .ThenBy(change => change.TaskId, StringComparer.Ordinal)
            .ToList();
    }

    private static ItemKey KeyOf(ItemDates dates) => new(dates.PbiId, dates.TaskId);
}
