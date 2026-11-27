namespace PowerLoom.Features.Schedule.Models;

// How many agent runs go in parallel, and where the number comes from (a CapacitySources value).
public sealed record Capacity(int Lanes, string Source);
