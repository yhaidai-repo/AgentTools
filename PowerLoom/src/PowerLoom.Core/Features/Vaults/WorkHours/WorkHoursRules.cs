using System.Globalization;
using NodaTime;
using PowerLoom.Features.Vaults.WorkHours.Models;

namespace PowerLoom.Features.Vaults.WorkHours;

public static class WorkHoursRules
{
    private const string TimeFormat = "HH:mm";

    public static string? ProblemOf(WorkHoursSettings settings) => TimeZoneProblem(settings.TimeZone) ?? DaysProblem(settings.Days) ?? HoursProblem(settings.Start, settings.End);

    // NodaTime's own TZDB, not TimeZoneInfo: with InvariantGlobalization a Windows host can't look up IANA ids.
    private static string? TimeZoneProblem(string? id)
    {
        if (id is not null && DateTimeZoneProviders.Tzdb.Ids.Contains(id))
            return null;

        return $"Not a time zone: {id}. Give an IANA id like Europe/Kyiv, America/New_York or UTC.";
    }

    private static string? DaysProblem(List<int>? days)
    {
        if (days is { Count: > 0 } && days.All(day => day is >= 1 and <= 7))
            return null;

        return "Give at least one working day, each 1 (Monday) to 7 (Sunday).";
    }

    private static string? HoursProblem(string? start, string? end)
    {
        if (!TryReadTime(start, out var from) || !TryReadTime(end, out var to))
            return $"The day's start and end are times like 09:00 and 17:00 ({TimeFormat}).";

        return from < to ? null : "The day must start before it ends.";
    }

    private static bool TryReadTime(string? value, out TimeOnly time) => TimeOnly.TryParseExact(value, TimeFormat, CultureInfo.InvariantCulture, DateTimeStyles.None, out time);
}
