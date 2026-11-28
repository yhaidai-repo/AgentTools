using PowerLoom.Features.Schedule.Models;

namespace PowerLoom.Features.Schedule.CalendarSync;

// Numbers each part's slots in time order: what writes the events and what reads them back must number alike.
public static class SlotChunks
{
    public static IReadOnlyList<SlotChunk> Of(IEnumerable<PlannedSlot> slots)
    {
        return slots
            .GroupBy(slot => new PartKey(new ItemKey(slot.PbiId, slot.TaskId), slot.Stage, slot.Kind))
            .SelectMany(part => part
                .OrderBy(slot => slot.StartsAt)
                .ThenBy(slot => slot.EndsAt)
                .Select((slot, chunk) => new SlotChunk(new SlotId(part.Key, chunk), slot)))
            .ToList();
    }
}
