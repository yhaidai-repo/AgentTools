namespace PowerLoom.Features.Schedule.Models;

// What applying a proposed forecast would change, as it was when proposed.
public sealed record ScheduleDiffSummary(int SlotsAdded, int SlotsRemoved, IReadOnlyList<ItemChange> ChangedItems);
