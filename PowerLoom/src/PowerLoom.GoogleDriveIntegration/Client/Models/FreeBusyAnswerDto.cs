namespace PowerLoom.GoogleDriveIntegration.Client.Models;

public sealed record FreeBusyAnswerDto(IReadOnlyDictionary<string, FreeBusyCalendarDto>? Calendars);
