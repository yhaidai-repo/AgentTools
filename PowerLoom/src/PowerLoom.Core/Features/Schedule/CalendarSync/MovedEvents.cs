using PowerLoom.Features.GoogleCalendar.Models;
using PowerLoom.Features.Schedule.Models;

namespace PowerLoom.Features.Schedule.CalendarSync;

// The saved slots as the user's moves in Google leave them: a moved one takes its event's times and is locked, so the
// forecast keeps it there like any saved lock. An event made all-day has no times to keep, so it counts as not moved.
public static class MovedEvents
{
    public static IReadOnlyList<PlannedSlot> Apply(IReadOnlyList<PlannedSlot> saved, IReadOnlyList<CalendarEvent> events)
    {
        var moves = MovesOf(events);

        return SlotChunks.Of(saved)
            .Select(chunk => moves.TryGetValue(chunk.Id, out var move) ? MovedTo(chunk.Slot, move) : chunk.Slot)
            .ToList();
    }

    private static Dictionary<SlotId, SlotTag> MovesOf(IReadOnlyList<CalendarEvent> events)
    {
        return events.Select(MoveOf)
            .OfType<SlotTag>()
            .GroupBy(move => move.Id)
            .ToDictionary(moves => moves.Key, moves => moves.First());
    }

    // Where the user put the event, or null when it stands where PowerLoom wrote it.
    private static SlotTag? MoveOf(CalendarEvent item)
    {
        var written = item.Slot is null ? null : SlotTags.Parse(item.Slot);

        if (written is null || item.Start is not { } start || item.End is not { } end)
            return null;

        var now = written with { StartsAt = ForecastRequestRules.ToWholeMinute(start), EndsAt = ForecastRequestRules.ToWholeMinute(end) };

        return now != written && now.StartsAt < now.EndsAt ? now : null;
    }

    private static PlannedSlot MovedTo(PlannedSlot slot, SlotTag move) => slot with { StartsAt = move.StartsAt, EndsAt = move.EndsAt, Locked = true };
}
