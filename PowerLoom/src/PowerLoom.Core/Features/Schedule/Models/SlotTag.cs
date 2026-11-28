namespace PowerLoom.Features.Schedule.Models;

// What PowerLoom keeps on an event it writes: which slot it stands for and the UTC times it wrote.
public sealed record SlotTag(SlotId Id, DateTime StartsAt, DateTime EndsAt);
