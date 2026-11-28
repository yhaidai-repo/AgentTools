namespace PowerLoom.Features.Schedule.Models;

// One slot of a part, as a calendar event names it: Chunk counts the part's slots in time order, from 0.
public sealed record SlotId(PartKey Part, int Chunk);
