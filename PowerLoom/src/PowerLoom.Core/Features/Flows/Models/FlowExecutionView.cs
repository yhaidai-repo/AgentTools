namespace PowerLoom.Features.Flows.Models;

public sealed record FlowExecutionView(
    string Id,
    string FlowId,
    int FlowVersion,
    string Vault,
    string TargetKind,
    int? PbiId,
    string? ItemId,
    string Status,
    string? Error,
    DateTime StartedAt,
    DateTime? FinishedAt,
    FlowDefinitionInput Definition,
    List<FlowStepView> Steps,
    List<FlowLoopView> Loops,
    string? StartedOverFrom = null,
    List<string>? Warnings = null);

// One agent node of the execution and the task that stands for it (phase 2): the task's status (kebab-case, as the
// item_status enum spells it), or "pending" while the execution runs without one ("optional-not-called" when only optional calls lead to its node and their callers are done), "skipped" once it finished without.
// `Round` is the round of the task for a node in a loop (FlowLoops), else null.
public sealed record FlowStepView(string NodeId, string? ItemId, string Status, int Runs, string Agent, string Kind, int? Round = null);
