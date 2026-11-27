using PowerLoom.Features.GoogleCalendar.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.GoogleCalendar;

// The vault's Google Calendar settings in PowerLoom's `config` table, under the key the Configuration page reads.
public sealed class GoogleCalendarSettingsStore(PowerLoomDbContext db)
{
    private const string StoredKey = "googleCalendar";

    public async Task<GoogleCalendarSettings> ReadAsync(string vault, CancellationToken cancellation) => await VaultSettings.ReadAsync<GoogleCalendarSettings>(db, vault, StoredKey, cancellation) ?? new GoogleCalendarSettings();

    public Task SaveAsync(string vault, GoogleCalendarSettings settings, CancellationToken cancellation) => VaultSettings.SaveAsync(db, vault, StoredKey, settings, cancellation);
}
