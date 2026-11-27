namespace PowerLoom.Features.Schedule.Models;

// What saving a forecast would change; with no added and no removed slot nothing is written.
public sealed record ScheduleDiff(IReadOnlyList<PlannedSlot> AddedSlots, IReadOnlyList<PlannedSlot> RemovedSlots, IReadOnlyList<ItemChange> ChangedItems)
{
    public bool IsEmpty() => AddedSlots.Count == 0 && RemovedSlots.Count == 0;
}
