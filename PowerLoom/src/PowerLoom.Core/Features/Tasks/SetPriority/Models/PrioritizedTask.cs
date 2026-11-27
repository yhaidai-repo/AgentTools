namespace PowerLoom.Features.Tasks.SetPriority.Models;

public sealed record PrioritizedTask(string Id, int? PbiId, int? Priority);
