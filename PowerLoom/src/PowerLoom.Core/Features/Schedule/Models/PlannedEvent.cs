using PowerLoom.Features.GoogleCalendar.Models;

namespace PowerLoom.Features.Schedule.Models;

// An event the saved schedule wants in the calendar.
public sealed record PlannedEvent(SlotId Id, CalendarEventDraft Draft);
