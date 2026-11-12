namespace PowerLoom.MailIntegration.Features.Connection.Models;

// The vault's mail sync as the page sees it. `RedirectUri` is what the Google and Entra apps must list (empty until Mail:PublicBaseUrl is set).
public sealed record MailSummary(MailOAuthSummary OAuth, IReadOnlyList<MailboxSummary> Mailboxes, string RedirectUri);
