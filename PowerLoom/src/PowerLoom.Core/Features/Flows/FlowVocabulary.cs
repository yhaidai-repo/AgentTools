using PowerLoom.Domain.Tasks;

namespace PowerLoom.Features.Flows;

// The words of a flow row and its executions, as the TypeScript side spells them (packages/core/src/models/FlowDefinition.ts).
public static class FlowStatuses
{
    public const string Running = "running";

    public const string Done = "done";

    public const string Failed = "failed";

    public const string Cancelled = "cancelled";

    // Every other status is active and holds the execution's PBI and task (FlowTargetGuard).
    public static readonly string[] Finished = FlowTasks.FinishedExecutions;
}

public static class FlowTargetKinds
{
    public const string Pbi = "pbi";

    public const string Task = "task";

    public const string NewTask = "new-task";
}

public static class FlowNodeTypes
{
    public const string Agent = "agent";
}

public static class FlowEdgeKinds
{
    public const string Required = "required";

    public const string Optional = "optional";
}
