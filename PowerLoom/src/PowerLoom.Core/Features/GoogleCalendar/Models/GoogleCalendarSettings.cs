namespace PowerLoom.Features.GoogleCalendar.Models;

// A vault's Google Calendar (user decision 2026-11-28): the switch, the "PowerLoom" calendar PowerLoom made, and the last
// write to it. The sign-in is the Google account's, shared with Drive.
public sealed class GoogleCalendarSettings
{
    public bool Enabled { get; set; }

    public string CalendarId { get; set; } = "";

    public CalendarPush? LastPush { get; set; }
}
