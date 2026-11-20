namespace PowerLoom.Features.Tasks.RecoverInterrupted.Models;

// The tasks the runner is running now (none at a cold start): their runs stay.
public sealed record RecoverInterruptedRequest(List<string> LiveTaskIds);
