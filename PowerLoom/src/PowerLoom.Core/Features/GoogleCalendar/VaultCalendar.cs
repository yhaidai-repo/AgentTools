using PowerLoom.Features.GoogleCalendar.Models;

namespace PowerLoom.Features.GoogleCalendar;

// A vault's "PowerLoom" calendar: whether Google may be called for it, and the id of the calendar PowerLoom made.
public sealed class VaultCalendar(GoogleCalendarSettingsStore store, IGoogleCalendarAccounts accounts, ICalendarApi api)
{
    /// <summary>The account to call Google with; null while Calendar is off or not allowed, and then Google isn't called.</summary>
    public async Task<CalendarAccount?> OpenAsync(string vault, CancellationToken cancellation)
    {
        var settings = await store.ReadAsync(vault, cancellation);

        return settings.Enabled ? await accounts.FindAsync(vault, cancellation) : null;
    }

    /// <summary>The calendar's id, made now when there is none or it was deleted in Google; a new id is saved.</summary>
    public async Task<string> EnsureAsync(string vault, CalendarAccount account, CancellationToken cancellation)
    {
        var settings = await store.ReadAsync(vault, cancellation);
        var id = await api.EnsureCalendarAsync(account, settings.CalendarId, cancellation);

        if (id == settings.CalendarId)
            return id;

        settings.CalendarId = id;
        await store.SaveAsync(vault, settings, cancellation);

        return id;
    }
}
