namespace PowerLoom.Features.Agents.RunOutputs.Models;

// Who a planning or implementation version belongs to: a PBI or, for work without one, a task. Exactly one is set.
public sealed record OutputOwner(int? PbiId, string? TaskId);
