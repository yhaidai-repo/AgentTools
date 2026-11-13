using System;

namespace PowerLoom.Persistence.Entities;

// One run of a flow for a PBI or a task: the definition as it was when the run started, and how it ended.
public partial class FlowExecution
{
    public string Id { get; set; } = null!;

    public string FlowId { get; set; } = null!;

    public int FlowVersion { get; set; }

    public string Definition { get; set; } = null!;

    public string Vault { get; set; } = null!;

    public string TargetKind { get; set; } = null!;

    public int? PbiId { get; set; }

    public string? ItemId { get; set; }

    // What it holds while active (user rule 2026-11-12, FlowTargetGuard): the PBI of its target (an old PBI execution's own, else
    // the target task's) and its target task. Null on an execution that was already active beside an older one on the same
    // PBI or task when the rule came in.
    public int? TargetPbiId { get; set; }

    public string? TargetItemId { get; set; }

    // The sync event that started it; null for a run started by hand.
    public long? TriggerEventId { get; set; }

    // The execution this one started over (any target); it does not carry the old one's trigger event.
    public string? StartedOverFrom { get; set; }

    public string Status { get; set; } = null!;

    public string? Error { get; set; }

    public DateTime StartedAt { get; set; }

    public DateTime? FinishedAt { get; set; }

    public virtual Flow Flow { get; set; } = null!;

    public virtual FlowTriggerEvent? TriggerEvent { get; set; }
}
