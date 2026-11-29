namespace PowerLoom.MailIntegration.Client.Models;

// The client a mailbox signs in and refreshes its token with: the vault's Google account client for Gmail, the Entra app for Microsoft 365.
public sealed record MailOAuthApp(string ClientId, string ClientSecret);
