namespace PowerLoom.MailIntegration.Features.Connection.Models;

// Where to send the browser to sign in, and the redirect URI the provider will return to (it must be registered in the Google or Entra app).
public sealed record MailAuthorizeUrl(string Url, string RedirectUri);
