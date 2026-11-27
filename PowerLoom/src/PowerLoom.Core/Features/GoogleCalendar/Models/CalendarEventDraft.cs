namespace PowerLoom.Features.GoogleCalendar.Models;

// An event as PowerLoom writes it: `Slot` names the planned part it stands for; a busy event blocks the time, a free one only shows.
public sealed record CalendarEventDraft(string Slot, string Title, DateTimeOffset Start, DateTimeOffset End, bool Busy);
