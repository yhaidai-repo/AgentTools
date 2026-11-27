namespace PowerLoom.Features.GoogleCalendar.Models;

// A time the calendar is busy: from `Start` up to, not including, `End`.
public sealed record BusyTime(DateTimeOffset Start, DateTimeOffset End);
