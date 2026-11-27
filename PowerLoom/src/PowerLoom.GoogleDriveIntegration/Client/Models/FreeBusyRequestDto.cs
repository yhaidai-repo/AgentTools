namespace PowerLoom.GoogleDriveIntegration.Client.Models;

public sealed record FreeBusyRequestDto(DateTimeOffset TimeMin, DateTimeOffset TimeMax, IReadOnlyList<CalendarIdDto> Items);
