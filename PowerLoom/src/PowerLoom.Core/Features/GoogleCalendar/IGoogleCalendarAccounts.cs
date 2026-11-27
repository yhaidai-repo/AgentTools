using PowerLoom.Features.GoogleCalendar.Models;

namespace PowerLoom.Features.GoogleCalendar;

// The vault's Google sign-in as Calendar uses it; the Google integration keeps it.
public interface IGoogleCalendarAccounts
{
    /// <summary>The signed-in account; null while nobody is signed in or the sign-in doesn't allow Calendar.</summary>
    Task<CalendarAccount?> FindAsync(string vault, CancellationToken cancellation);
}
