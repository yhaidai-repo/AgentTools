using PowerLoom.Features.GoogleAccount.Models;

namespace PowerLoom.Features.GoogleAccount;

// The vault's Google OAuth client as other integrations use it (Gmail mailboxes sign in with it); the Google integration keeps it.
public interface IGoogleOAuthClients
{
    /// <summary>The vault's client; null while its ID or secret isn't saved.</summary>
    Task<GoogleClient?> FindAsync(string vault, CancellationToken cancellation);
}
