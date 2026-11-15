namespace PowerLoom.Features.Tasks.RemoveDependency.Models;

// The task's PBI, or null for a task without one.
public sealed record RemoveDependencyRequest(int? AdoId);
