using PowerLoom.Features.GoogleCalendar;
using PowerLoom.Features.GoogleCalendar.Models;
using PowerLoom.Infrastructure.Google;

namespace PowerLoom.Api.Tests.Probes;

// Google Calendar in memory: `Calendars` holds each calendar's events, `Busy` the primary calendar's busy times; a set
// `Refusal` makes every call fail, or only `RefusedCall`'s when that is set. `Calls` names what was asked.
public sealed class FakeCalendarApi : ICalendarApi
{
    private int _made;

    public Dictionary<string, List<CalendarEvent>> Calendars { get; } = [];

    public List<BusyTime> Busy { get; } = [];

    public List<string> Calls { get; } = [];

    public string? Refusal { get; set; }

    public string? RefusedCall { get; set; }

    public string? RefusalActivationUrl { get; set; }

    public Task<string> EnsureCalendarAsync(CalendarAccount account, string calendarId, CancellationToken cancellation)
    {
        Record("ensure");

        if (Calendars.ContainsKey(calendarId))
            return Task.FromResult(calendarId);

        var id = $"calendar-{++_made}";

        Calendars[id] = [];

        return Task.FromResult(id);
    }

    public Task<IReadOnlyList<CalendarEvent>> ListEventsAsync(CalendarAccount account, string calendarId, DateTimeOffset? from, CancellationToken cancellation)
    {
        Record("list");

        if (!Calendars.TryGetValue(calendarId, out var events))
            throw new GoogleRequestException(404, "Google answered 404: Not Found");

        return Task.FromResult<IReadOnlyList<CalendarEvent>>(events.Where(item => from is null || item.End is null || item.End > from).ToList());
    }

    public Task<CalendarEvent> InsertEventAsync(CalendarAccount account, string calendarId, CalendarEventDraft draft, CancellationToken cancellation)
    {
        Record("insert");

        var item = EventOf($"event-{++_made}", draft);

        Calendars[calendarId].Add(item);

        return Task.FromResult(item);
    }

    public Task PatchEventAsync(CalendarAccount account, string calendarId, string eventId, CalendarEventDraft draft, CancellationToken cancellation)
    {
        Record("patch");

        var events = Calendars[calendarId];

        events[events.FindIndex(item => item.Id == eventId)] = EventOf(eventId, draft);

        return Task.CompletedTask;
    }

    public Task DeleteEventAsync(CalendarAccount account, string calendarId, string eventId, CancellationToken cancellation)
    {
        Record("delete");
        Calendars[calendarId].RemoveAll(item => item.Id == eventId);

        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<BusyTime>> BusyAsync(CalendarAccount account, DateTimeOffset from, DateTimeOffset to, CancellationToken cancellation)
    {
        Record("busy");

        return Task.FromResult<IReadOnlyList<BusyTime>>(Busy.Where(time => time.End > from && time.Start < to).ToList());
    }

    private static CalendarEvent EventOf(string id, CalendarEventDraft draft) => new(id, draft.Slot, draft.Title, draft.Start, draft.End, draft.Busy);

    private void Record(string call)
    {
        Calls.Add(call);

        if (Refusal is not null && (RefusedCall ?? call) == call)
            throw new GoogleRequestException(403, Refusal, RefusalActivationUrl);
    }
}
