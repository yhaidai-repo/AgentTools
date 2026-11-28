using PowerLoom.Features.GoogleCalendar.Models;
using PowerLoom.Features.Schedule.Models;

namespace PowerLoom.Features.Schedule.CalendarSync;

// The events a saved schedule shows (user decision 2026-11-28): the user's stages busy, the agents' free, and a short free
// marker when each item's result is there. Only what has not ended is shown; past events stay as they are.
public static class PlannedEvents
{
    private const string ResultStage = "result";
    private const string MarkerKind = "marker";
    private const string UnknownTitle = "Planned work";

    private static readonly TimeSpan MarkerLength = TimeSpan.FromMinutes(15);

    public static IReadOnlyList<PlannedEvent> Of(SavedWorkSchedule schedule, IReadOnlyDictionary<ItemKey, string> titles, DateTime now)
    {
        var stages = SlotChunks.Of(schedule.Slots).Select(chunk => StageEvent(chunk, TitleOf(chunk.Id.Part.Item, titles)));
        var results = schedule.Items.Select(dates => ResultEvent(dates, titles));

        return stages.Concat(results).Where(item => item.Draft.End.UtcDateTime > now).ToList();
    }

    private static PlannedEvent StageEvent(SlotChunk chunk, string title)
    {
        var slot = chunk.Slot;
        var isUser = slot.Kind == SlotKinds.User;
        var worker = isUser ? "you" : "agent";

        return EventOf(new SlotTag(chunk.Id, slot.StartsAt, slot.EndsAt), $"{title}: {slot.Stage} ({worker})", isUser);
    }

    private static PlannedEvent ResultEvent(ItemDates dates, IReadOnlyDictionary<ItemKey, string> titles)
    {
        var item = new ItemKey(dates.PbiId, dates.TaskId);
        var id = new SlotId(new PartKey(item, ResultStage, MarkerKind), 0);

        return EventOf(new SlotTag(id, dates.Result, dates.Result + MarkerLength), $"Result: {TitleOf(item, titles)}", busy: false);
    }

    private static PlannedEvent EventOf(SlotTag tag, string title, bool busy)
    {
        var draft = new CalendarEventDraft(SlotTags.Format(tag), title, new DateTimeOffset(tag.StartsAt, TimeSpan.Zero), new DateTimeOffset(tag.EndsAt, TimeSpan.Zero), busy);

        return new PlannedEvent(tag.Id, draft);
    }

    private static string TitleOf(ItemKey item, IReadOnlyDictionary<ItemKey, string> titles) => titles.GetValueOrDefault(item, UnknownTitle);
}
