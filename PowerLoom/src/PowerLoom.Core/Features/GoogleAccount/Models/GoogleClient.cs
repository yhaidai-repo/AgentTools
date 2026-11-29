namespace PowerLoom.Features.GoogleAccount.Models;

// The user's own Google OAuth client (a Desktop app): its ID and secret.
public sealed record GoogleClient(string Id, string Secret);
