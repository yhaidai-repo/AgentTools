namespace PowerLoom.MailIntegration.Features.Connection.Models;

// Where the provider returns the browser. Gmail signs in with the Google account's Desktop client, whose redirect is the Configuration
// page's own address; Microsoft 365 returns to PowerLoom's callback (Mail:PublicBaseUrl) and ignores it.
public sealed record AuthorizeMailboxRequest(string? RedirectUri);
