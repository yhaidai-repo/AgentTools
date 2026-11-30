using System;
using System.Collections.Generic;

namespace PowerLoom.Persistence.Entities;

// A reusable agent workflow (PowerLoom Flow, phase 1): the canvas definition as JSON, versioned on every save.
public partial class Flow
{
    public string Id { get; set; } = null!;

    public string Vault { get; set; } = null!;

    public string Name { get; set; } = null!;

    public int Version { get; set; }

    public string Definition { get; set; } = null!;

    public string? Position { get; set; }

    // The sync event that starts the flow (FlowTriggers); null = started by hand or schedule only.
    public string? Trigger { get; set; }

    // The trigger's own setting, as JSON: for New mail the sender and subject filter (MailTriggerFilter); null = none.
    public string? TriggerFilter { get; set; }

    // The Schedule trigger's own setting, as JSON (FlowSchedule: the cron, and when it was saved); null for any other trigger.
    public string? Schedule { get; set; }

    // Whether a person approves before the next step, for every execution of the flow, run by hand or by a trigger: `ask` or `auto`.
    public string Approval { get; set; } = "ask";

    // The flow's one-line purpose, shown on the Flows list; null = none.
    public string? Description { get; set; }

    public DateTime CreatedAt { get; set; }

    public DateTime UpdatedAt { get; set; }

    public virtual Vault VaultNavigation { get; set; } = null!;

    public virtual ICollection<FlowExecution> Executions { get; set; } = new List<FlowExecution>();
}
