using PowerLoom.Features.GoogleCalendar.Models;

namespace PowerLoom.GoogleDriveIntegration.Features.Calendar.Models;

// `SignedIn`: someone is signed in and allowed Calendar.
public sealed record GoogleCalendarSummary(bool Enabled, bool SignedIn, bool HasCalendar, CalendarPush? LastPush);
