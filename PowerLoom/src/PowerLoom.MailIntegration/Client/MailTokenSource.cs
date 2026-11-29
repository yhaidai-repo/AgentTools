using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Client;

// A mailbox's access token: the cached one, or a new one traded for its refresh token (token refresh). A provider that rotates the
// refresh token (Microsoft) has the new one saved, but only if the mailbox still exists with the token that was traded: a rotation never
// brings back a removed mailbox or overwrites a newer sign-in.
public sealed class MailTokenSource(OAuthTokens tokens, MailOAuthApps apps, MailSettingsStore settings, MailTokenCache cache, TimeProvider time)
{
    public async Task<string> AccessTokenAsync(string vault, string mailboxId, CancellationToken cancellation)
    {
        if (cache.Get(mailboxId, time.GetUtcNow().UtcDateTime) is { } cached)
            return cached;

        var all = await settings.ReadAsync(vault, cancellation);
        var mailbox = all.Mailboxes.SingleOrDefault(entry => entry.Id == mailboxId) ?? throw new MailRequestException(404, "The mailbox is not connected any more.");

        if (mailbox.RefreshToken.Length == 0)
            throw new MailRequestException(401, $"{mailbox.Name} is not signed in: connect it again.");

        var app = await apps.FindAsync(vault, mailbox.Kind, all.OAuth, cancellation) ?? throw new MailRequestException(401, MailProviders.MissingClientMessage(mailbox.Kind));
        var fresh = await tokens.RefreshAsync(mailbox.Kind, all.OAuth, app, mailbox.RefreshToken, cancellation);

        await KeepRotatedRefreshTokenAsync(vault, mailboxId, mailbox.RefreshToken, fresh, cancellation);
        cache.Set(mailboxId, fresh.AccessToken, time.GetUtcNow().UtcDateTime.AddSeconds(fresh.ExpiresIn));

        return fresh.AccessToken;
    }

    private async Task KeepRotatedRefreshTokenAsync(string vault, string mailboxId, string traded, TokenResponse fresh, CancellationToken cancellation)
    {
        if (string.IsNullOrEmpty(fresh.RefreshToken) || fresh.RefreshToken == traded)
            return;

        await settings.UpdateAsync(vault, all => (0, Rotate(all, mailboxId, traded, fresh.RefreshToken)), cancellation);
    }

    private static bool Rotate(MailSettings all, string mailboxId, string traded, string rotated)
    {
        var mailbox = all.Mailboxes.SingleOrDefault(entry => entry.Id == mailboxId);

        if (mailbox is null || mailbox.RefreshToken != traded)
            return false;

        mailbox.RefreshToken = rotated;

        return true;
    }
}
