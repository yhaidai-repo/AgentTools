using PowerLoom.Features.GoogleCalendar;
using PowerLoom.Features.GoogleCalendar.Models;
using PowerLoom.GoogleDriveIntegration.Settings;

namespace PowerLoom.GoogleDriveIntegration.Features.Calendar;

public sealed class GoogleCalendarAccounts(GoogleDriveSettingsStore store) : IGoogleCalendarAccounts
{
    public async Task<CalendarAccount?> FindAsync(string vault, CancellationToken cancellation)
    {
        var settings = await store.ReadAsync(vault, cancellation);

        return settings.AllowsCalendar ? new CalendarAccount(settings.ClientId, settings.ClientSecret, settings.RefreshToken) : null;
    }
}
