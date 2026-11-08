namespace PowerLoom.Features.Flows.Models;

// Run a flow for one target of its vault: a PBI (`pbiId`), an open task (`itemId`), or a new task made for the run
// (`title`, `description`, `acceptanceCriteria`, the `repos` its agents work in and the `pbiId` it is for, when Azure DevOps
// is active). A task becomes the task of the flow's first agent. A new task's `approval` ("ask" when left out) goes on its
// run config, which the run reads like any task's.
public sealed record RunFlowInput(string Vault, FlowTargetInput Target);

public sealed record FlowTargetInput(string Kind, int? PbiId, string? ItemId, string? Title = null, string? Description = null, string? AcceptanceCriteria = null, List<string>? Repos = null, string? Approval = null);
