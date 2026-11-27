using PowerLoom.Features.GoogleCalendar.Models;

namespace PowerLoom.GoogleDriveIntegration.Client.Models;

public sealed record FreeBusyCalendarDto(IReadOnlyList<BusyTime>? Busy, IReadOnlyList<FreeBusyErrorDto>? Errors);
