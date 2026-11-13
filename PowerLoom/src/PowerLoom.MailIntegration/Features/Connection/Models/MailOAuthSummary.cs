namespace PowerLoom.MailIntegration.Features.Connection.Models;

// What the page may see of the OAuth apps: the ids and the tenant, never the secrets.
public sealed record MailOAuthSummary(string GoogleClientId, bool HasGoogleSecret, string MicrosoftClientId, bool HasMicrosoftSecret, string MicrosoftTenant);
