using System;

namespace PowerLoom.Persistence.Entities;

// One occurrence a sync raised for the flows of a vault (a new bug, a new PBI, a PR listed for the user, new reviewer
// comments), recorded once per vault, trigger and subject; `Outcome` says what became of it. The executions it started
// carry its id (`flow_execution.trigger_event_id`). For `ado.newPbi` the rows are also the PBIs already seen.
public partial class FlowTriggerEvent
{
    public long Id { get; set; }

    public string Vault { get; set; } = null!;

    public string Trigger { get; set; } = null!;

    public string SubjectKey { get; set; } = null!;

    public string Payload { get; set; } = null!;

    public string Outcome { get; set; } = null!;

    public string? Detail { get; set; }

    public DateTime RaisedAt { get; set; }

    // When the message that is running the event's flows claimed it (outcome `running`).
    public DateTime? ClaimedAt { get; set; }

    // Outcome `waiting`: the execution that holds the event's PBI, and since when the event waits for it.
    public string? WaitingFor { get; set; }

    public DateTime? WaitingSince { get; set; }

    public virtual Vault VaultNavigation { get; set; } = null!;

    public virtual ICollection<FlowExecution> Executions { get; set; } = new List<FlowExecution>();
}
