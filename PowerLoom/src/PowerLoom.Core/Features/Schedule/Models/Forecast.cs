namespace PowerLoom.Features.Schedule.Models;

public sealed record Forecast(IReadOnlyList<PlannedSlot> Slots, IReadOnlyList<ItemDates> Items);
