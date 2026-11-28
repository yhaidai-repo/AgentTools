using System.Globalization;
using PowerLoom.Features.Schedule.Models;

namespace PowerLoom.Features.Schedule.CalendarSync;

// An event's `powerloomSlot`: item|stage|kind|chunk|start|end, as in `pbi:12|implement|user|0|20261127T0900Z|20261127T1100Z`.
// The times are the ones PowerLoom wrote, so an event whose times differ from them was moved in Google. Comparing with the
// saved slot instead would read every event a failed write left behind as moved.
public static class SlotTags
{
    private const char Separator = '|';
    private const int Fields = 6;
    private const string PbiPrefix = "pbi:";
    private const string TaskPrefix = "task:";
    private const string TimeFormat = "yyyyMMdd'T'HHmm'Z'";

    public static string Format(SlotTag tag)
    {
        var (item, stage, kind) = tag.Id.Part;

        return string.Join(Separator, ItemText(item), stage, kind, tag.Id.Chunk.ToString(CultureInfo.InvariantCulture), TimeText(tag.StartsAt), TimeText(tag.EndsAt));
    }

    /// <summary>Null for a text PowerLoom didn't format.</summary>
    public static SlotTag? Parse(string text)
    {
        var fields = text.Split(Separator);

        if (fields.Length != Fields)
            return null;

        var item = ItemOf(fields[0]);
        var startsAt = TimeOf(fields[4]);
        var endsAt = TimeOf(fields[5]);

        if (item is null || startsAt is null || endsAt is null || !int.TryParse(fields[3], NumberStyles.None, CultureInfo.InvariantCulture, out var chunk))
            return null;

        return new SlotTag(new SlotId(new PartKey(item, fields[1], fields[2]), chunk), startsAt.Value, endsAt.Value);
    }

    private static string ItemText(ItemKey item) => item.PbiId is { } id ? $"{PbiPrefix}{id.ToString(CultureInfo.InvariantCulture)}" : $"{TaskPrefix}{item.TaskId}";

    private static ItemKey? ItemOf(string text)
    {
        if (text.StartsWith(TaskPrefix, StringComparison.Ordinal))
            return new ItemKey(null, text[TaskPrefix.Length..]);

        var isPbi = text.StartsWith(PbiPrefix, StringComparison.Ordinal);

        return isPbi && int.TryParse(text[PbiPrefix.Length..], NumberStyles.None, CultureInfo.InvariantCulture, out var id) ? new ItemKey(id, null) : null;
    }

    private static string TimeText(DateTime time) => time.ToString(TimeFormat, CultureInfo.InvariantCulture);

    private static DateTime? TimeOf(string text)
    {
        var styles = DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal;

        return DateTime.TryParseExact(text, TimeFormat, CultureInfo.InvariantCulture, styles, out var time) ? time : null;
    }
}
