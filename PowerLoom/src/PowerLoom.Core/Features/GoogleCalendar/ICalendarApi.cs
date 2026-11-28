using PowerLoom.Features.GoogleCalendar.Models;

namespace PowerLoom.Features.GoogleCalendar;

// Google Calendar as PowerLoom needs it. Every call throws GoogleRequestException when Google refuses or can't be reached.
// Take the account from VaultCalendar.OpenAsync: it gives none while Calendar is off or not allowed.
public interface ICalendarApi
{
    /// <summary>The id of the "PowerLoom" calendar: `calendarId` while it exists, else a new calendar's (empty: none yet).</summary>
    Task<string> EnsureCalendarAsync(CalendarAccount account, string calendarId, CancellationToken cancellation);

    /// <summary>The calendar's events that end after `from` (null: all), recurring ones one by one, deleted ones left out.</summary>
    Task<IReadOnlyList<CalendarEvent>> ListEventsAsync(CalendarAccount account, string calendarId, DateTimeOffset? from, CancellationToken cancellation);

    /// <summary>Adds an event, its slot kept as the private extended property `powerloomSlot`.</summary>
    Task<CalendarEvent> InsertEventAsync(CalendarAccount account, string calendarId, CalendarEventDraft draft, CancellationToken cancellation);

    /// <summary>Sets an existing event's slot, title, times and busy state to the draft's.</summary>
    Task PatchEventAsync(CalendarAccount account, string calendarId, string eventId, CalendarEventDraft draft, CancellationToken cancellation);

    /// <summary>Removes an event; one already gone counts as removed.</summary>
    Task DeleteEventAsync(CalendarAccount account, string calendarId, string eventId, CancellationToken cancellation);

    /// <summary>When the account's primary calendar is busy between `from` and `to`: times only, no titles.</summary>
    Task<IReadOnlyList<BusyTime>> BusyAsync(CalendarAccount account, DateTimeOffset from, DateTimeOffset to, CancellationToken cancellation);
}
