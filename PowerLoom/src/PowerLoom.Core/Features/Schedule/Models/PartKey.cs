namespace PowerLoom.Features.Schedule.Models;

// The agent's or the user's share of one stage of an item.
public sealed record PartKey(ItemKey Item, string Stage, string Kind);
