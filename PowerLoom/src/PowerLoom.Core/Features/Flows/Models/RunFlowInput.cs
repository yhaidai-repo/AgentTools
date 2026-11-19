namespace PowerLoom.Features.Flows.Models;

// Run a flow for one target of its vault, always a task (plan AB): an agent task nobody works on (`itemId`: open, blocked, done or cancelled; the start reopens it), or a new task made for the run
// (`title`, `description` as its one instruction, the `repos` its agents work in and the `pbiId` it is for). A task becomes
// the task of the flow's first agent. A new task's `approval` ("ask" when left out) goes on its run config, which the run reads
// like any task's. A PBI is no target: a sync event on a PBI makes the first task itself (FlowTriggerRuns).
public sealed record RunFlowInput(string Vault, FlowTargetInput Target);

public sealed record FlowTargetInput(string Kind, int? PbiId, string? ItemId, string? Title = null, string? Description = null, List<string>? Repos = null, string? Approval = null);
