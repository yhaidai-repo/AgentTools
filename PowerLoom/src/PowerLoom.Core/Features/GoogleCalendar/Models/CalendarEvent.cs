namespace PowerLoom.Features.GoogleCalendar.Models;

// An event as Google holds it: no `Slot` on one PowerLoom didn't write; no `Start` or `End` on one made all-day in Google.
public sealed record CalendarEvent(string Id, string? Slot, string Title, DateTimeOffset? Start, DateTimeOffset? End, bool Busy);
