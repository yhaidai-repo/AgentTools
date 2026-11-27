namespace PowerLoom.Features.Schedule.Models;

// SavedAt is null while nothing is saved.
public sealed record SavedWorkSchedule(DateTime? SavedAt, IReadOnlyList<PlannedSlot> Slots, IReadOnlyList<ItemDates> Items);
