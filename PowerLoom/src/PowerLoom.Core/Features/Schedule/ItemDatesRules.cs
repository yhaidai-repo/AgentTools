using NodaTime;
using PowerLoom.Features.Schedule.Models;

namespace PowerLoom.Features.Schedule;

// Each item's dates from its slots, computed or saved. Implementation starts with the implement stage, or with the first
// stage left when it has no implement slot; the result is there when its last slot ends.
public static class ItemDatesRules
{
    public static IReadOnlyList<ItemDates> Of(IEnumerable<PlannedSlot> slots, SprintDeadline deadline)
    {
        return slots
            .GroupBy(slot => new ItemKey(slot.PbiId, slot.TaskId))
            .Select(item => DatesOf(item.Key, item.ToList(), deadline))
            .OrderBy(dates => dates.ImplementationStart)
            .ThenBy(dates => dates.PbiId)
            .ThenBy(dates => dates.TaskId, StringComparer.Ordinal)
            .ToList();
    }

    private static ItemDates DatesOf(ItemKey item, IReadOnlyList<PlannedSlot> slots, SprintDeadline deadline)
    {
        var implementation = ImplementationSlots(slots);
        var result = slots.Max(slot => slot.EndsAt);

        return new ItemDates(
            item.PbiId, item.TaskId,
            implementation.Min(slot => slot.StartsAt), result,
            implementation.Min(slot => slot.BoundStartsAt), slots.Max(slot => slot.BoundEndsAt),
            IsLate(item, result, deadline));
    }

    private static IReadOnlyList<PlannedSlot> ImplementationSlots(IReadOnlyList<PlannedSlot> slots)
    {
        var stage = slots.Any(slot => slot.Stage == EstimateStages.Implement)
            ? EstimateStages.Implement
            : slots.MinBy(slot => EstimateStages.PositionOf(slot.Stage))!.Stage;

        return slots.Where(slot => slot.Stage == stage).ToList();
    }

    // Only a PBI of the current sprint can be late: nothing else was promised for its finish.
    private static bool IsLate(ItemKey item, DateTime result, SprintDeadline deadline)
    {
        if (item.PbiId is not { } pbi || !deadline.SprintPbis.Contains(pbi))
            return false;

        var zone = DateTimeZoneProviders.Tzdb[deadline.TimeZone];
        var day = Instant.FromDateTimeUtc(result).InZone(zone).Date.ToDateOnly();

        return deadline.Finish is { } finish && day > finish;
    }
}
