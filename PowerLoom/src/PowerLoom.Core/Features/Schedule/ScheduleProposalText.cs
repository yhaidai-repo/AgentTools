using System.Globalization;
using PowerLoom.Features.Schedule.Models;

namespace PowerLoom.Features.Schedule;

// What the user reads on a proposal: the items that move to another day, turn late or not, appear or drop out.
public static class ScheduleProposalText
{
    private const int TitleMax = 120;
    private const int RowsShown = 40;

    public static string TitleOf(ScheduleDiffSummary summary)
    {
        var title = $"Apply the new work schedule? {summary.ChangedItems.Count} item(s) get other times";

        return title[..Math.Min(title.Length, TitleMax)];
    }

    public static string BodyOf(ScheduleDiffSummary summary, IReadOnlyDictionary<ItemKey, string> titles, string timeZone)
    {
        var rows = summary.ChangedItems.Where(change => IsNews(change, timeZone)).Select(change => RowOf(change, titles, timeZone)).ToList();
        var lines = new List<string> { "Apply forecasts again and saves the result, so its dates can differ a little from these. Reject keeps the saved schedule.", "" };

        lines.AddRange(rows.Count == 0 ? ["No item moves to another day."] : TableOf(rows));

        return string.Join('\n', lines);
    }

    private static IEnumerable<string> TableOf(IReadOnlyList<string> rows)
    {
        var more = rows.Count > RowsShown ? new[] { "", $"And {rows.Count - RowsShown} more." } : [];

        return ["| Item | Saved result | New result |", "| --- | --- | --- |", .. rows.Take(RowsShown), .. more];
    }

    // Slots start at the time of the forecast, so most times move a little each time: only a change of day or of lateness counts.
    private static bool IsNews(ItemChange change, string timeZone)
    {
        if (change.Saved is not { } saved || change.Forecast is not { } forecast)
            return true;

        return saved.Late != forecast.Late || LocalDays.Of(saved.Result, timeZone) != LocalDays.Of(forecast.Result, timeZone);
    }

    private static string RowOf(ItemChange change, IReadOnlyDictionary<ItemKey, string> titles, string timeZone)
    {
        var key = new ItemKey(change.PbiId, change.TaskId);
        var name = change.PbiId is { } pbi ? $"PBI-{pbi}" : change.TaskId;
        var title = titles.GetValueOrDefault(key, "").Replace("|", "\\|");

        return $"| {name} {title} | {ResultOf(change.Saved, timeZone)} | {ResultOf(change.Forecast, timeZone)} |";
    }

    private static string ResultOf(ItemDates? dates, string timeZone)
    {
        if (dates is null)
            return "not planned";

        var day = LocalDays.Of(dates.Result, timeZone).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

        return dates.Late ? $"{day}, after the sprint" : day;
    }
}
