using PowerLoom.Features.GoogleAccount;
using PowerLoom.Features.GoogleAccount.Models;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Client;

// Finds the client a mailbox signs in with (user decision 2026-11-29): a Gmail mailbox of a vault uses that vault's Google account client, so
// there is one Google client to set up; Microsoft 365 uses the Entra app saved with the mail settings.
public sealed class MailOAuthApps(IGoogleOAuthClients googleClients)
{
    public Task<GoogleClient?> FindGoogleAsync(string vault, CancellationToken cancellation) => googleClients.FindAsync(vault, cancellation);

    public async Task<MailOAuthApp?> FindAsync(string vault, string kind, MailOAuthClients clients, CancellationToken cancellation)
    {
        var google = kind == MailboxKinds.Gmail ? await FindGoogleAsync(vault, cancellation) : null;

        return MailProviders.AppOf(kind, clients, google);
    }
}
