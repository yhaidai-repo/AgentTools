namespace PowerLoom.Features.Flows.Models;

// Run a flow for one target of its vault: a PBI (`pbiId`), an open task (`itemId`), or a new task made for the run
// (`title`, `description`, `acceptanceCriteria`, the `repos` its agents work in and the `pbiId` it is for, when Azure DevOps
// is active). A task becomes the task of the flow's first agent. `Approval` is the run's mode, "ask" or "auto" ("ask" when
// left out): chosen per execution, it replaces the flow's and every node's saved approval in the execution's definition.
public sealed record RunFlowInput(string Vault, FlowTargetInput Target, string? Approval = null);

public sealed record FlowTargetInput(string Kind, int? PbiId, string? ItemId, string? Title = null, string? Description = null, string? AcceptanceCriteria = null, List<string>? Repos = null);
