using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Options;
using PowerLoom.Contracts;
using PowerLoom.Infrastructure.OAuth;
using PowerLoom.MailIntegration.Client;
using PowerLoom.MailIntegration.Features.Connection.Models;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Features.Connection;

// The OAuth sign-in of a Gmail or Microsoft 365 mailbox (plan AD): the authorise step builds the provider's URL (code flow with PKCE,
// read-only scope) and remembers it as pending; the callback, where the provider sends the browser back, takes the pending sign-in (once:
// it is removed before the code is traded), trades the code for tokens (so the secret and the tokens never reach the browser) and keeps
// the refresh token and the account. A pending sign-in lives 15 minutes. The redirect URI comes only from Mail:PublicBaseUrl. Every
// change of the settings goes through MailSettingsStore.UpdateAsync, so two sign-ins started at once both survive.
public sealed class MailSignIn(MailSettingsStore settings, OAuthTokens oauth, MailTokenCache tokenCache, IOptions<MailOptions> options, TimeProvider time)
{
    public const string CallbackPath = "/api/mail/oauth/callback";

    private static readonly TimeSpan PendingLifetime = TimeSpan.FromMinutes(15);

    public static string RedirectUriOf(string baseUrl) => string.IsNullOrWhiteSpace(baseUrl) ? "" : $"{baseUrl.Trim().TrimEnd('/')}{CallbackPath}";

    public Task<Outcome<MailAuthorizeUrl>> AuthorizeAsync(string vault, string mailboxId, CancellationToken cancellation)
    {
        var redirectUri = RedirectUriOf(options.Value.PublicBaseUrl);
        var pending = NewPending(vault, mailboxId, redirectUri);

        return settings.UpdateAsync(vault, all => StartSignIn(all, vault, mailboxId, redirectUri, pending), cancellation);
    }

    // The provider's answer, as the callback received it: the mailbox's name when the sign-in worked, else why not.
    public async Task<Outcome<string>> CompleteAsync(string? state, string? code, string? providerError, CancellationToken cancellation)
    {
        var vault = VaultOf(state);

        if (vault is null)
            return Outcome<string>.Failure(Problem.Invalid("This sign-in link is not one PowerLoom started."));

        var pending = await settings.UpdateAsync(vault, all => TakePending(all, state!), cancellation);

        if (pending is null)
            return Outcome<string>.Failure(Problem.Invalid("This sign-in has expired, was used already, or its mailbox was removed: start it again from Configuration."));

        if (!string.IsNullOrEmpty(providerError) || string.IsNullOrEmpty(code))
            return Outcome<string>.Failure(Problem.Invalid($"The provider did not sign in: {(string.IsNullOrEmpty(providerError) ? "no code came back" : providerError)}."));

        return await TradeAsync(vault, pending, code, cancellation);
    }

    private async Task<Outcome<string>> TradeAsync(string vault, PendingAuthorisation pending, string code, CancellationToken cancellation)
    {
        var all = await settings.ReadAsync(vault, cancellation);
        var mailbox = all.Mailboxes.SingleOrDefault(entry => entry.Id == pending.MailboxId);

        if (mailbox is null)
            return Outcome<string>.Failure(Problem.Invalid("The mailbox was removed while the sign-in was open."));

        try
        {
            var tokens = await oauth.ExchangeCodeAsync(mailbox.Kind, all.OAuth, code, pending.Verifier, pending.RedirectUri, cancellation);

            if (string.IsNullOrEmpty(tokens.RefreshToken))
                return Outcome<string>.Failure(Problem.Invalid("The provider gave no refresh token: remove PowerLoom's access in your Google or Microsoft account settings, then sign in again."));

            if (!IdTokenAccount.TryRead(tokens.IdToken, out var account))
                return Outcome<string>.Failure(Problem.Invalid("The provider's ID token could not be read, so the sign-in was not kept. Try again."));

            tokenCache.Forget(mailbox.Id);

            return await settings.UpdateAsync(vault, current => KeepTokens(current, pending.MailboxId, tokens.RefreshToken, account), cancellation);
        }
        catch (MailRequestException error)
        {
            return Outcome<string>.Failure(Problem.Invalid($"The provider refused the sign-in: {error.Message}"));
        }
    }

    private (Outcome<MailAuthorizeUrl>, bool) StartSignIn(MailSettings all, string vault, string mailboxId, string redirectUri, (PendingAuthorisation Authorisation, string Challenge) pending)
    {
        var mailbox = all.Mailboxes.SingleOrDefault(entry => entry.Id == mailboxId);
        var problem = ProblemOf(vault, mailbox, all.OAuth, redirectUri);

        if (problem is not null)
            return (Outcome<MailAuthorizeUrl>.Failure(problem), false);

        all.Pending = [.. all.Pending.Where(entry => entry.ExpiresAt > Now() && entry.MailboxId != mailboxId), pending.Authorisation];

        return (Outcome<MailAuthorizeUrl>.Success(new MailAuthorizeUrl(UrlOf(mailbox!.Kind, all.OAuth, pending), redirectUri)), true);
    }

    // Removes the pending sign-in with this state, and returns it if it was there and had not expired.
    private (PendingAuthorisation?, bool) TakePending(MailSettings all, string state)
    {
        var found = all.Pending.SingleOrDefault(entry => entry.State == state);

        if (found is null)
            return (null, false);

        all.Pending.Remove(found);

        return (found.ExpiresAt > Now() && all.Mailboxes.Any(entry => entry.Id == found.MailboxId) ? found : null, true);
    }

    private static (Outcome<string>, bool) KeepTokens(MailSettings all, string mailboxId, string refreshToken, string? account)
    {
        var mailbox = all.Mailboxes.SingleOrDefault(entry => entry.Id == mailboxId);

        if (mailbox is null)
            return (Outcome<string>.Failure(Problem.Invalid("The mailbox was removed while the sign-in was open.")), false);

        mailbox.RefreshToken = refreshToken;
        mailbox.Account = account ?? mailbox.Account;

        return (Outcome<string>.Success(mailbox.Name), true);
    }

    private static Problem? ProblemOf(string vault, MailboxConnection? mailbox, MailOAuthClients clients, string redirectUri)
    {
        if (mailbox is null)
            return Problem.NotFound($"That mailbox isn't connected to {vault}.");

        if (!MailboxKinds.IsOAuth(mailbox.Kind))
            return Problem.Invalid($"{mailbox.Name} is an IMAP mailbox: it signs in with its app password, not OAuth.");

        if (!MailProviders.HasClient(mailbox.Kind, clients))
            return Problem.Invalid($"Enter the {(mailbox.Kind == MailboxKinds.Gmail ? "Google" : "Microsoft")} OAuth app's client ID and secret in Configuration first.");

        return redirectUri.Length == 0 ? Problem.Invalid("PowerLoom doesn't know its own address: set Mail:PublicBaseUrl (Mail__PublicBaseUrl).") : null;
    }

    private (PendingAuthorisation Authorisation, string Challenge) NewPending(string vault, string mailboxId, string redirectUri)
    {
        var verifier = Base64Url.Encode(RandomNumberGenerator.GetBytes(32));
        var state = $"{Base64Url.Encode(Encoding.UTF8.GetBytes(vault))}.{Base64Url.Encode(RandomNumberGenerator.GetBytes(18))}";
        var challenge = Base64Url.Encode(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));

        return (new PendingAuthorisation { State = state, MailboxId = mailboxId, Verifier = verifier, RedirectUri = redirectUri, ExpiresAt = Now() + PendingLifetime }, challenge);
    }

    private static string UrlOf(string kind, MailOAuthClients clients, (PendingAuthorisation Authorisation, string Challenge) pending)
    {
        var query = new Dictionary<string, string?>
        {
            ["client_id"] = MailProviders.ClientId(kind, clients),
            ["redirect_uri"] = pending.Authorisation.RedirectUri,
            ["response_type"] = "code",
            ["scope"] = MailProviders.Scope(kind),
            ["state"] = pending.Authorisation.State,
            ["code_challenge"] = pending.Challenge,
            ["code_challenge_method"] = "S256",
        };

        // Google only issues a refresh token to a consent that asks for offline access; Microsoft's answer comes back in the query string.
        if (kind == MailboxKinds.Gmail)
        {
            query["access_type"] = "offline";
            query["prompt"] = "consent";
        }
        else
        {
            query["response_mode"] = "query";
        }

        return QueryHelpers.AddQueryString(MailProviders.AuthorizeUrl(kind, clients), query);
    }

    private static string? VaultOf(string? state)
    {
        var encoded = state?.Split('.').FirstOrDefault();

        try
        {
            return string.IsNullOrEmpty(encoded) || !state!.Contains('.') ? null : Encoding.UTF8.GetString(Base64Url.Decode(encoded));
        }
        catch (FormatException)
        {
            return null;
        }
    }

    private DateTime Now() => time.GetUtcNow().UtcDateTime;
}
