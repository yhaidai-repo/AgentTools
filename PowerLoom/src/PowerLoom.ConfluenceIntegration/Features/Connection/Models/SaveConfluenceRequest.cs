namespace PowerLoom.ConfluenceIntegration.Features.Connection.Models;

// An empty token keeps the saved one (the PowerLoom-wide token of .env while the vault has none saved).
public sealed record SaveConfluenceRequest(bool Enabled, string Site, string Email, string? ApiToken);
