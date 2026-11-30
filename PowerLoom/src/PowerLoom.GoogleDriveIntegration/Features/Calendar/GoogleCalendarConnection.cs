using PowerLoom.Contracts;
using PowerLoom.Features.GoogleCalendar;
using PowerLoom.GoogleDriveIntegration.Client;
using PowerLoom.GoogleDriveIntegration.Features.Calendar.Models;
using PowerLoom.Infrastructure.Google;

namespace PowerLoom.GoogleDriveIntegration.Features.Calendar;

// Configuration → Data → Google account → Google Calendar (user decision 2026-11-28): the vault's switch and "Create calendar now".
public sealed class GoogleCalendarConnection(GoogleCalendarSettingsStore store, IGoogleCalendarAccounts accounts, VaultCalendar calendar)
{
    private const string NotOpen = "Switch Google Calendar on and sign in with Google, allowing Calendar, first.";

    public async Task<GoogleCalendarSummary> SaveAsync(string vault, SaveGoogleCalendarRequest request, CancellationToken cancellation)
    {
        var settings = await store.ReadAsync(vault, cancellation);

        settings.Enabled = request.Enabled;
        await store.SaveAsync(vault, settings, cancellation);

        return await SummaryAsync(vault, cancellation);
    }

    public async Task<Outcome<GoogleCalendarSummary>> CreateCalendarAsync(string vault, CancellationToken cancellation)
    {
        var account = await calendar.OpenAsync(vault, cancellation);

        if (account is null)
            return Outcome<GoogleCalendarSummary>.Failure(Problem.Invalid(NotOpen));

        try
        {
            await calendar.EnsureAsync(vault, account, cancellation);
        }
        catch (GoogleRequestException error)
        {
            return Outcome<GoogleCalendarSummary>.Failure(GoogleProblems.Invalid(error));
        }

        return Outcome<GoogleCalendarSummary>.Success(await SummaryAsync(vault, cancellation));
    }

    private async Task<GoogleCalendarSummary> SummaryAsync(string vault, CancellationToken cancellation)
    {
        var settings = await store.ReadAsync(vault, cancellation);
        var account = await accounts.FindAsync(vault, cancellation);

        return new GoogleCalendarSummary(settings.Enabled, account is not null, settings.CalendarId.Length > 0, settings.LastPush);
    }
}
