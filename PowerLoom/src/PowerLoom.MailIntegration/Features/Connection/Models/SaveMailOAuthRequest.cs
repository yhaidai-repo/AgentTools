namespace PowerLoom.MailIntegration.Features.Connection.Models;

// The Microsoft app form (Configuration's integration settings): an empty secret keeps the saved one. `MicrosoftTenant`: an id or domain, or `common`.
public sealed record SaveMailOAuthRequest(string? MicrosoftClientId, string? MicrosoftClientSecret, string? MicrosoftTenant);
