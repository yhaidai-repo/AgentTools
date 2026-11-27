using NodaTime;

namespace PowerLoom.Features.Schedule;

public static class LocalDays
{
    // The calendar day a UTC time falls on in a time zone (a TZDB id).
    public static DateOnly Of(DateTime utc, string timeZone)
    {
        var zone = DateTimeZoneProviders.Tzdb[timeZone];

        return Instant.FromDateTimeUtc(utc).InZone(zone).Date.ToDateOnly();
    }
}
