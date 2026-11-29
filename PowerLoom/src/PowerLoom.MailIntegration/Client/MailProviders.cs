using PowerLoom.Features.GoogleAccount.Models;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Client;

// Where each OAuth kind signs in and which read-only scope it asks for (plan AD). Gmail: the read-only Gmail scope. Microsoft 365: Graph's
// read-only mail scope. Both ask for the account's email (openid email) to show it on the page.
public static class MailProviders
{
    public const string GmailReadOnlyScope = "https://www.googleapis.com/auth/gmail.readonly";

    public const string GraphReadScope = "Mail.Read";

    public static string AuthorizeUrl(string kind, MailOAuthClients clients) => kind == MailboxKinds.Gmail
        ? "https://accounts.google.com/o/oauth2/v2/auth"
        : $"https://login.microsoftonline.com/{Tenant(clients)}/oauth2/v2.0/authorize";

    public static string TokenUrl(string kind, MailOAuthClients clients) => kind == MailboxKinds.Gmail
        ? "https://oauth2.googleapis.com/token"
        : $"https://login.microsoftonline.com/{Tenant(clients)}/oauth2/v2.0/token";

    public static string Scope(string kind) => kind == MailboxKinds.Gmail ? $"openid email {GmailReadOnlyScope}" : $"openid email offline_access {GraphReadScope}";

    // The client a mailbox of this kind signs in with: Gmail the vault's Google account client, Microsoft 365 the Entra app; null when it isn't set.
    public static MailOAuthApp? AppOf(string kind, MailOAuthClients clients, GoogleClient? google)
    {
        if (kind == MailboxKinds.Gmail)
            return google is null ? null : new MailOAuthApp(google.Id, google.Secret);

        return clients.HasMicrosoft ? new MailOAuthApp(clients.MicrosoftClientId, clients.MicrosoftClientSecret) : null;
    }

    public static string MissingClientMessage(string kind) => kind == MailboxKinds.Gmail
        ? "Set up the Google account first: Gmail mailboxes sign in with its OAuth client."
        : "Enter the Microsoft OAuth app's client ID and secret in Configuration first.";

    // Whether the Authentication-Results header whose authserv-id is `authservId` (null: the header has none) was written by the mailbox's
    // own provider: Gmail's `mx.google.com`; Microsoft's own names (a header without an id, which Exchange Online also writes, can't be told from a forged one
    // and is not trusted); for IMAP only
    // the id the mailbox is set to expect, none by default, since any server may name itself anything.
    public static bool TrustsAuthservId(MailboxConnection mailbox, string? authservId)
    {
        return mailbox.Kind switch
        {
            MailboxKinds.Gmail => string.Equals(authservId, "mx.google.com", StringComparison.OrdinalIgnoreCase),
            MailboxKinds.Microsoft365 => authservId is not null && IsMicrosoftName(authservId),
            _ => !string.IsNullOrWhiteSpace(mailbox.DmarcAuthservId) && string.Equals(authservId, mailbox.DmarcAuthservId.Trim(), StringComparison.OrdinalIgnoreCase),
        };
    }

    private static bool IsMicrosoftName(string id)
    {
        return id.EndsWith(".outlook.com", StringComparison.OrdinalIgnoreCase) || id.EndsWith(".microsoft.com", StringComparison.OrdinalIgnoreCase) || id.Equals("microsoft.com", StringComparison.OrdinalIgnoreCase);
    }

    private static string Tenant(MailOAuthClients clients) => string.IsNullOrWhiteSpace(clients.MicrosoftTenant) ? "common" : Uri.EscapeDataString(clients.MicrosoftTenant.Trim());
}
