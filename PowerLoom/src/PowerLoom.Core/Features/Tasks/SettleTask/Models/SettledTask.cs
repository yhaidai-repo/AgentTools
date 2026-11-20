namespace PowerLoom.Features.Tasks.SettleTask.Models;

// `Applied` is false when the task was no longer in progress (a repeated call).
public sealed record SettledTask(bool Applied);
