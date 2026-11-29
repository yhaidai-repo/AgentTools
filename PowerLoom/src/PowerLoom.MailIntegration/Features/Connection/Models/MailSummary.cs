namespace PowerLoom.MailIntegration.Features.Connection.Models;

// The vault's mail sync as the page sees it. `RedirectUri` is what the Entra app must list (empty until Mail:PublicBaseUrl is set).
// `HasGoogleClient`: the vault's Google account has its OAuth client, which Gmail mailboxes sign in with.
public sealed record MailSummary(MailOAuthSummary OAuth, IReadOnlyList<MailboxSummary> Mailboxes, string RedirectUri, bool HasGoogleClient);
