using System.Net;
using PowerLoom.Features.GoogleCalendar;
using PowerLoom.Features.GoogleCalendar.Models;
using PowerLoom.Features.Schedule.Models;
using PowerLoom.Infrastructure.Google;

namespace PowerLoom.Features.Schedule.CalendarSync;

// What a forecast reads from Google: when the user's primary calendar is busy, and the PowerLoom calendar's events. It
// writes nothing, and a failing Google is an answer, not an error.
public sealed class ScheduleCalendarReader(VaultCalendar calendar, GoogleCalendarSettingsStore store, ICalendarApi api)
{
    // Google documents no longest free/busy range, so it is asked in windows; work planned past the last one ignores busy times.
    private const int BusyWindows = 3;

    private static readonly TimeSpan BusyWindow = TimeSpan.FromDays(60);

    public async Task<GoogleSnapshot> ReadAsync(string vault, DateTimeOffset now, CancellationToken cancellation)
    {
        var account = await calendar.OpenAsync(vault, cancellation);

        if (account is null)
            return GoogleSnapshot.Off;

        try
        {
            var busy = await BusyAsync(account, now, cancellation);
            var events = await EventsAsync(vault, account, now, cancellation);

            return GoogleSnapshot.Used(busy, events);
        }
        catch (GoogleRequestException error)
        {
            return GoogleSnapshot.Failed(error.Message);
        }
    }

    private async Task<IReadOnlyList<BusyTime>> BusyAsync(CalendarAccount account, DateTimeOffset from, CancellationToken cancellation)
    {
        var busy = new List<BusyTime>();

        for (var window = 0; window < BusyWindows; window++)
        {
            var start = from + window * BusyWindow;

            busy.AddRange(await api.BusyAsync(account, start, start + BusyWindow, cancellation));
        }

        return busy;
    }

    // No calendar yet, or one deleted in Google, has no events: the next save makes it.
    private async Task<IReadOnlyList<CalendarEvent>> EventsAsync(string vault, CalendarAccount account, DateTimeOffset from, CancellationToken cancellation)
    {
        var settings = await store.ReadAsync(vault, cancellation);

        if (settings.CalendarId.Length == 0)
            return [];

        try
        {
            return await api.ListEventsAsync(account, settings.CalendarId, from, cancellation);
        }
        catch (GoogleRequestException error) when ((HttpStatusCode)error.Status is HttpStatusCode.NotFound or HttpStatusCode.Gone)
        {
            return [];
        }
    }
}
