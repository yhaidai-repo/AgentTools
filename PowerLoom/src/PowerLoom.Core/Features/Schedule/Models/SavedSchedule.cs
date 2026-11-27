namespace PowerLoom.Features.Schedule.Models;

// SavedAt is null while nothing is saved.
public sealed record SavedSchedule(DateTime? SavedAt, IReadOnlyList<PlannedSlot> Slots, IReadOnlyList<ItemDates> Items);
