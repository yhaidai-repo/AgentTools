namespace PowerLoom.Features.Schedule.Models;

// A computed forecast against the saved schedule. Google: a GoogleUse value. Saved: this request wrote it.
public sealed record ScheduleForecast(
    IReadOnlyList<PlannedSlot> Slots,
    IReadOnlyList<ItemDates> Items,
    ScheduleDiff Diff,
    int Lanes,
    string CapacitySource,
    string Google,
    bool Saved);
