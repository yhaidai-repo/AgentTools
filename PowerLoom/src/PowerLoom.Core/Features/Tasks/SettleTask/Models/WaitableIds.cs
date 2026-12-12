namespace PowerLoom.Features.Tasks.SettleTask.Models;

// The items a run named to wait for: the ones the task may wait for, and the ones that already wait for the task (waiting for them
// would make each wait for the other).
public sealed record WaitableIds(List<string> Kept, List<string> Dropped);
