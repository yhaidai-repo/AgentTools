namespace PowerLoom.Features.Schedule.Models;

// An item whose dates differ from the saved ones; null on the side that does not plan it.
public sealed record ItemChange(int? PbiId, string? TaskId, ItemDates? Saved, ItemDates? Forecast);
