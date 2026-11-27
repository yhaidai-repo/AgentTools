using PowerLoom.Features.Schedule.Models;

namespace PowerLoom.Features.Schedule;

// Slots as every answer lists them: by time, then item, stage and kind.
public static class SlotOrder
{
    public static IReadOnlyList<PlannedSlot> Sort(IEnumerable<PlannedSlot> slots)
    {
        return slots
            .OrderBy(slot => slot.StartsAt)
            .ThenBy(slot => slot.PbiId)
            .ThenBy(slot => slot.TaskId, StringComparer.Ordinal)
            .ThenBy(slot => EstimateStages.PositionOf(slot.Stage))
            .ThenBy(slot => slot.Kind, StringComparer.Ordinal)
            .ThenBy(slot => slot.EndsAt)
            .ToList();
    }
}
