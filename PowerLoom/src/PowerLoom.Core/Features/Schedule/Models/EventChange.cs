using PowerLoom.Features.GoogleCalendar.Models;

namespace PowerLoom.Features.Schedule.Models;

// One write to the calendar: no EventId adds the draft, no Draft removes the event, both change it.
public sealed record EventChange(string? EventId, CalendarEventDraft? Draft);
