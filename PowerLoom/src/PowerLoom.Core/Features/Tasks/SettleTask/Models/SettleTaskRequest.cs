namespace PowerLoom.Features.Tasks.SettleTask.Models;

// `Ids` are the items to wait for (Wait, Budget) or the ones that are closed already (Release); `Reason` is the writer's own, when
// it has one (Wait). `PartialResults` is how many runs in a row ended partial with nothing to wait for (Rerun, Partial).
public sealed record SettleTaskRequest(SettleKind Kind, long? RunId, List<string> Ids, string? Reason, int? PartialResults = null);
