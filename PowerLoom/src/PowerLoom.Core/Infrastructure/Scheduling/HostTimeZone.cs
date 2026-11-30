using NodaTime;

namespace PowerLoom.Infrastructure.Scheduling;

// The time zone of the PC PowerLoom runs on (user decision 2026-12-01: times are the user's own, so a zone nobody saved is this one, not
// UTC). The install and every deploy write it into .env as POWERLOOM_TIME_ZONE (an IANA id); an id PowerLoom can't read, or none, is UTC.
public sealed class HostTimeZone(string? configured)
{
    public const string Variable = "POWERLOOM_TIME_ZONE";
    public const string Utc = "UTC";

    public string Id { get; } = ReadableOrUtc(configured);

    private static string ReadableOrUtc(string? configured)
    {
        var id = configured?.Trim();

        return id is not null && IsIanaId(id) && CronDue.IsValid("* * * * *", id) ? id : Utc;
    }

    // NodaTime's TZDB lists IANA ids only, which the Work hours and the browser's zone list need (the cron engine alone also takes Windows names).
    private static bool IsIanaId(string id) => DateTimeZoneProviders.Tzdb.Ids.Contains(id);
}
