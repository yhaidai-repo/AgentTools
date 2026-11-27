namespace PowerLoom.Domain.Tasks.Models;

// What a time question is about (`data.timeSpent`): one question per distinct marker.
public sealed record TimeSpentMarker(string? ExecutionId, int? PbiId, string? TaskId);
