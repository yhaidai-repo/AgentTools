namespace PowerLoom.Features.GoogleCalendar.Models;

// How a write of the schedule to the calendar went.
public sealed record CalendarPush(DateTimeOffset At, bool Ok, string? Error);
