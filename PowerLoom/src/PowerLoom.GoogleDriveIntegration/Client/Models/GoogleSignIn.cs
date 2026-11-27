namespace PowerLoom.GoogleDriveIntegration.Client.Models;

// What a finished sign-in leaves: the refresh token, the account's email and the scopes the user allowed.
public sealed record GoogleSignIn(string RefreshToken, string Account, IReadOnlyList<string> GrantedScopes);
