using PowerLoom.Features.GoogleCalendar.Models;
using PowerLoom.Features.Schedule.Models;

namespace PowerLoom.Features.Schedule.CalendarSync;

// The writes that make the calendar show the planned events; none when it already does. Events PowerLoom didn't write are
// left alone.
public static class EventChanges
{
    // Removals first, then the rest soonest first: a capped write leaves the farthest events for later.
    public static IReadOnlyList<EventChange> Between(IReadOnlyList<PlannedEvent> planned, IReadOnlyList<CalendarEvent> existing)
    {
        var ours = existing.Where(item => item.Slot is not null).ToList();
        var bySlot = FirstBySlot(ours);
        var kept = planned.Select(item => bySlot.GetValueOrDefault(item.Id)?.Id).OfType<string>().ToHashSet();
        var removals = ours.Where(item => !kept.Contains(item.Id)).Select(item => new EventChange(item.Id, null));
        var writes = planned
            .Where(item => !IsShown(item, bySlot))
            .OrderBy(item => item.Draft.Start)
            .Select(item => new EventChange(bySlot.GetValueOrDefault(item.Id)?.Id, item.Draft));

        return [.. removals, .. writes];
    }

    // A copy of an event carries its slot too: one of them stays, the others are removed.
    private static Dictionary<SlotId, CalendarEvent> FirstBySlot(IReadOnlyList<CalendarEvent> events)
    {
        return events.Select(item => (Tag: SlotTags.Parse(item.Slot!), Event: item))
            .Where(entry => entry.Tag is not null)
            .GroupBy(entry => entry.Tag!.Id, entry => entry.Event)
            .ToDictionary(slot => slot.Key, slot => slot.First());
    }

    private static bool IsShown(PlannedEvent planned, IReadOnlyDictionary<SlotId, CalendarEvent> bySlot)
    {
        return bySlot.TryGetValue(planned.Id, out var item)
            && new CalendarEventDraft(item.Slot!, item.Title, item.Start.GetValueOrDefault(), item.End.GetValueOrDefault(), item.Busy) == planned.Draft;
    }
}
