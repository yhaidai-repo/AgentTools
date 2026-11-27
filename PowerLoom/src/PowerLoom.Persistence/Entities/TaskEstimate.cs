namespace PowerLoom.Persistence.Entities;

// Every estimate an agent recorded with record_estimate on a task without a PBI, one per run: the columns of pbi_estimate
// under the task. A task with a PBI writes pbi_estimate instead.
public partial class TaskEstimate
{
    public int Id { get; set; }

    public string TaskId { get; set; } = null!;

    // Null once the run is deleted: the estimate stays as the task's history.
    public long? RunId { get; set; }

    // The agent id, e.g. better-refinement.
    public string Agent { get; set; } = null!;

    public decimal HumanHours { get; set; }

    public decimal? AgentHours { get; set; }

    // The user's own time over the stages; null for an estimate without stages.
    public decimal? UserHours { get; set; }

    // jsonb: the stages still ahead, each with agent and user hours.
    public string? Stages { get; set; }

    public short? Complexity { get; set; }

    public string? Confidence { get; set; }

    public string Basis { get; set; } = null!;

    public DateTime CreatedAt { get; set; }

    public virtual LocalItem Task { get; set; } = null!;

    public virtual AgentRun? Run { get; set; }
}
