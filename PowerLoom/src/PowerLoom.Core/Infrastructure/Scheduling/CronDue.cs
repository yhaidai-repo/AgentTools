using Cronos;
using TimeZoneConverter;

namespace PowerLoom.Infrastructure.Scheduling;

// Five-field cron, minute resolution (what pg-boss ran until now): read in UTC, or in the IANA time zone an entry names.
public static class CronDue
{
    private static readonly TimeSpan[] LatestSearchWindows = [TimeSpan.FromHours(1), TimeSpan.FromDays(1), TimeSpan.FromDays(30)];

    public static bool IsValid(string cron, string? timeZone = null) => TryParse(cron, out _) && TryZone(timeZone, out _);

    // Due when the minute is an occurrence of the expression. A tick never catches up on missed minutes. The occurrence after the
    // previous minute is asked for, not an inclusive one at this minute: in a zone's spring-forward gap (`30 2 * * *` on the night the
    // clocks skip 02:00 to 03:00) Cronos moves the run to the end of the gap, which only the first form returns.
    public static bool IsDue(string cron, DateTimeOffset minute, string? timeZone = null)
    {
        if (!TryParse(cron, out var expression) || !TryZone(timeZone, out var zone))
        {
            return false;
        }

        var at = minute.UtcDateTime;

        return expression.GetNextOccurrence(at.AddMinutes(-1), zone, inclusive: false) == at;
    }

    // The latest occurrence from `from` to `to`, both inclusive; null for none, or for an invalid expression or zone.
    public static DateTimeOffset? LatestBetween(string cron, DateTimeOffset from, DateTimeOffset to, string? timeZone = null)
    {
        if (from > to || !TryParse(cron, out var expression) || !TryZone(timeZone, out var zone))
        {
            return null;
        }

        var occurrences = expression.GetOccurrences(from.UtcDateTime, to.UtcDateTime, zone, fromInclusive: true, toInclusive: true);
        var latest = occurrences.Select(at => (DateTime?)at).LastOrDefault();

        return latest is null ? null : new DateTimeOffset(DateTime.SpecifyKind(latest.Value, DateTimeKind.Utc));
    }

    // More than one occurrence within 12 hours either side of the minute, which is itself one: a daily expression has its others at
    // least 23 hours away (the shorter day of a clock change), every 12 hours has them exactly 12 away.
    public static bool FiresMoreThanOncePerDay(string cron, DateTimeOffset minute, string? timeZone = null)
    {
        if (!TryParse(cron, out var expression) || !TryZone(timeZone, out var zone))
        {
            return false;
        }

        var at = minute.UtcDateTime;

        return expression.GetOccurrences(at.AddHours(-12), at.AddHours(12), zone, fromInclusive: true, toInclusive: true).Take(2).Count() > 1;
    }

    // Two occurrences less than `gap` apart in the year after `from`; found by walking the occurrences once, which stops at the first pair.
    public static bool FiresMoreOftenThan(string cron, TimeSpan gap, DateTimeOffset from)
    {
        if (!TryParse(cron, out var expression))
        {
            return false;
        }

        var start = from.UtcDateTime;
        var occurrences = expression.GetOccurrences(start, start.AddDays(366), fromInclusive: true, toInclusive: false);
        DateTime? previous = null;

        foreach (var occurrence in occurrences)
        {
            if (previous is not null && occurrence - previous.Value < gap)
            {
                return true;
            }

            previous = occurrence;
        }

        return false;
    }

    // The latest occurrence at or before `at`, looked for in the 30 days before it; null for none, or for an invalid expression or zone.
    // The search widens (1 hour, 1 day, 30 days) and stops at the first hit, so a frequent cron isn't enumerated over the whole month.
    public static DateTimeOffset? LatestBefore(string cron, DateTimeOffset at, string? timeZone = null)
    {
        return LatestSearchWindows.Select(window => LatestBetween(cron, at - window, at, timeZone)).FirstOrDefault(latest => latest is not null);
    }

    // The gap between the latest occurrence at or before `at` (looked for in the 30 days before) and the next one after it; null when
    // either is missing, or for an invalid expression or zone.
    public static TimeSpan? IntervalAround(string cron, DateTimeOffset at, string? timeZone = null)
    {
        var previous = LatestBefore(cron, at, timeZone);
        var next = NextAfter(cron, at, timeZone);

        return previous is null || next is null ? null : next - previous;
    }

    // The next minute the expression is due after `from`; null for an invalid expression.
    public static DateTimeOffset? NextAfter(string cron, DateTimeOffset from, string? timeZone = null)
    {
        if (!TryParse(cron, out var expression) || !TryZone(timeZone, out var zone))
        {
            return null;
        }

        var next = expression.GetNextOccurrence(from.UtcDateTime, zone, inclusive: false);

        return next is null ? null : new DateTimeOffset(next.Value, TimeSpan.Zero);
    }

    public static DateTimeOffset MinuteOf(DateTimeOffset time)
    {
        var utc = time.UtcDateTime;

        return new DateTimeOffset(utc.Year, utc.Month, utc.Day, utc.Hour, utc.Minute, 0, TimeSpan.Zero);
    }

    // The wall-clock time of `time` in the zone (UTC when none is named); null for an unknown zone.
    public static DateTime? LocalTimeOf(DateTimeOffset time, string? timeZone)
    {
        return TryZone(timeZone, out var zone) ? TimeZoneInfo.ConvertTime(time, zone).DateTime : null;
    }

    private static bool TryParse(string cron, out CronExpression expression)
    {
        try
        {
            expression = CronExpression.Parse(cron);

            return true;
        }
        catch (CronFormatException)
        {
            expression = null!;

            return false;
        }
    }

    private static bool TryZone(string? timeZone, out TimeZoneInfo zone)
    {
        zone = TimeZoneInfo.Utc;

        if (string.IsNullOrWhiteSpace(timeZone))
        {
            return true;
        }

        return TZConvert.TryGetTimeZoneInfo(timeZone, out zone!);
    }
}
