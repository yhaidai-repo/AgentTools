namespace PowerLoom.Features.Schedule.Models;

// A piece of planned work: a PBI, or a task without one.
public sealed record ItemKey(int? PbiId, string? TaskId);
