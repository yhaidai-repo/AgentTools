namespace PowerLoom.GoogleDriveIntegration.Client.Models;

public sealed record EventsPageDto(IReadOnlyList<EventDto>? Items, string? NextPageToken);
