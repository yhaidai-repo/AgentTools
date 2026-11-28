namespace PowerLoom.Features.GoogleCalendar.Models;

// The user's Google OAuth client and the signed-in account's refresh token.
public sealed record CalendarAccount(string ClientId, string ClientSecret, string RefreshToken);
