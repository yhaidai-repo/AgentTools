using System;
using System.Collections.Generic;

using PowerLoom.Persistence.Enums;

namespace PowerLoom.Persistence.Entities;

public partial class Bug
{
    public int WorkItemId { get; set; }

    public int PbiId { get; set; }

    public string ReportedBy { get; set; } = null!;

    public DateTime CreatedAt { get; set; }

    public PipelineStatus FoundIn { get; set; }

    public BugSource Source { get; set; }

    // How often the bug appeared (user decision 2026-11-09): when it is first seen (1) and again each time it is reopened in ADO
    // (Resolved/Closed/Done/Removed → open) or in PowerLoom; a text edit changes nothing.
    public int Appearance { get; set; } = 1;

    // How the bug was handed over once: `batch` (a refinement task of its parent, or an `ado.newBug` event), or `execution` (reported
    // by a task of a flow execution, which handles it through its calls). `HandledAppearance` is the appearance handed over: a
    // reopened bug is new again, never an execution-handled one.
    public string? HandledKind { get; set; }

    public int? HandledAppearance { get; set; }

    public string? HandledBatch { get; set; }

    public string? HandledExecutionId { get; set; }

    public DateTime? HandledAt { get; set; }

    // What a bug reported in PowerLoom is linked to, when known (user decision 2026-11-11): the task and the run that found it, and the
    // pull request it came from. The flow execution that found it is `HandledExecutionId`.
    public string? ReportedTaskId { get; set; }

    public long? ReportedRunId { get; set; }

    public int? PrId { get; set; }

    public virtual WorkItem Pbi { get; set; } = null!;

    public virtual WorkItem WorkItem { get; set; } = null!;

    public virtual FlowExecution? HandledExecution { get; set; }
}
