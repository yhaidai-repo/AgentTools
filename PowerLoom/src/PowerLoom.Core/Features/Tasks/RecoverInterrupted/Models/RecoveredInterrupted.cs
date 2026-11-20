namespace PowerLoom.Features.Tasks.RecoverInterrupted.Models;

public sealed record RecoveredInterrupted(List<long> FailedRunIds, List<string> TaskIds);
