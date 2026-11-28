using PowerLoom.Features.GoogleCalendar.Models;
using PowerLoom.Features.Schedule.CalendarSync;
using PowerLoom.Features.Schedule.Models;
using static PowerLoom.Api.Tests.Schedule.ForecastData;

namespace PowerLoom.Api.Tests.Schedule;

// How a slot is named on its event, and how the events' moves read back onto the saved slots.
public sealed class CalendarSyncRulesTests
{
    private static readonly PartKey Part = new(new ItemKey(12, null), "implement", SlotKinds.User);

    [Fact]
    public void A_slot_tag_reads_back_as_it_was_written()
    {
        var pbi = new SlotTag(new SlotId(Part, 3), Utc(27, 9), Utc(27, 11, 30));
        var task = new SlotTag(new SlotId(new PartKey(new ItemKey(null, "AT-1"), "docs", SlotKinds.Agent), 0), Utc(30, 0), Utc(30, 1));

        Assert.Equal("pbi:12|implement|user|3|20261127T0900Z|20261127T1130Z", SlotTags.Format(pbi));
        Assert.Equal((pbi, task), (SlotTags.Parse(SlotTags.Format(pbi)), SlotTags.Parse(SlotTags.Format(task))));
    }

    [Theory]
    [InlineData("")]
    [InlineData("pbi:12|implement|user|0")]
    [InlineData("pbi:x|implement|user|0|20261127T0900Z|20261127T1100Z")]
    [InlineData("pbi:12|implement|user|0|yesterday|20261127T1100Z")]
    public void A_text_powerloom_did_not_write_is_no_slot_tag(string text)
    {
        Assert.Null(SlotTags.Parse(text));
    }

    [Fact]
    public void Moving_one_chunk_locks_that_chunk_only()
    {
        PlannedSlot[] saved = [Slot(Utc(30, 9), Utc(30, 11)), Slot(Utc(27, 9), Utc(27, 11))];
        var second = new SlotTag(new SlotId(Part, 1), Utc(30, 9), Utc(30, 11));

        var kept = MovedEvents.Apply(saved, [Event(second, Utc(30, 14), Utc(30, 16))]);

        Assert.Equal(
            [(Utc(27, 9), false), (Utc(30, 14), true)],
            kept.OrderBy(slot => slot.StartsAt).Select(slot => (slot.StartsAt, slot.Locked)));
    }

    [Fact]
    public void An_event_where_it_was_written_or_made_all_day_moves_nothing()
    {
        PlannedSlot[] saved = [Slot(Utc(27, 9), Utc(27, 11))];
        var written = new SlotTag(new SlotId(Part, 0), Utc(27, 13), Utc(27, 14));
        var allDay = new CalendarEvent("all-day", SlotTags.Format(written), "title", null, null, true);

        var kept = MovedEvents.Apply(saved, [Event(written, Utc(27, 13), Utc(27, 14)), allDay]);

        Assert.Equal(saved, kept);
    }

    private static PlannedSlot Slot(DateTime startsAt, DateTime endsAt) => new(12, null, "implement", SlotKinds.User, startsAt, endsAt, startsAt, endsAt, false);

    private static CalendarEvent Event(SlotTag tag, DateTime start, DateTime end) => new("event", SlotTags.Format(tag), "title", new DateTimeOffset(start), new DateTimeOffset(end), true);
}
