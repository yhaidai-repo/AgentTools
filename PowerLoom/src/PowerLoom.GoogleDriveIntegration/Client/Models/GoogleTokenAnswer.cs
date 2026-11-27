namespace PowerLoom.GoogleDriveIntegration.Client.Models;

// `Scope`: what the user allowed, space separated.
public sealed record GoogleTokenAnswer(string AccessToken, string? RefreshToken, string? IdToken, int ExpiresIn, string? Scope);
