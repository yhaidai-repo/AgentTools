namespace PowerLoom.MailIntegration.Features.Connection.Models;

// What the page may see of the Microsoft app: the id and the tenant, never the secret. Gmail has no app of its own: it uses the Google account's.
public sealed record MailOAuthSummary(string MicrosoftClientId, bool HasMicrosoftSecret, string MicrosoftTenant);
