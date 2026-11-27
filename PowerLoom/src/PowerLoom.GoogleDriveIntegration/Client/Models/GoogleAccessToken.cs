namespace PowerLoom.GoogleDriveIntegration.Client.Models;

public sealed record GoogleAccessToken(string Token, DateTimeOffset ExpiresAt);
