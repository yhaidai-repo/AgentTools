namespace PowerLoom.MailIntegration.Client.Models;

// What an OAuth token endpoint answers (snake_case): a short-lived access token, a refresh token when it issues one (Google only on the
// first sign-in; Microsoft may rotate it on every refresh) and the sign-in's ID token.
public sealed record TokenResponse(string AccessToken, string? RefreshToken, string? IdToken, int ExpiresIn);
