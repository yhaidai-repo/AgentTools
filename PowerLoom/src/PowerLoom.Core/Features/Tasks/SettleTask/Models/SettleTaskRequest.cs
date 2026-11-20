namespace PowerLoom.Features.Tasks.SettleTask.Models;

// `Ids` are the items to wait for (Wait, Budget) or the ones that are closed already (Release); `Reason` is the writer's own, when
// it has one (Wait).
public sealed record SettleTaskRequest(SettleKind Kind, long? RunId, List<string> Ids, string? Reason);
