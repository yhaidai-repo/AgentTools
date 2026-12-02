namespace PowerLoom.Domain.Tasks.Models;

// A task for the person; `Data` is the item's JSON (`key` names its subject so a rerun never creates it twice). `Vault` is
// used only when there is no PBI: a PBI's task takes the PBI's vault. `ParentId` and `FlowExecutionId` place it under a task and in that
// task's flow execution.
public sealed record NewHumanTask(int? AdoId, string Title, string Body, long? RunId, string? Data, string? Vault = null, string? ParentId = null, string? FlowExecutionId = null);
