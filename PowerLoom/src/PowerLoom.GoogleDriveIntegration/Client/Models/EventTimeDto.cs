namespace PowerLoom.GoogleDriveIntegration.Client.Models;

// A timed event has `DateTime`, an all-day one `Date` (yyyy-MM-dd).
public sealed record EventTimeDto(DateTimeOffset? DateTime, string? Date);
