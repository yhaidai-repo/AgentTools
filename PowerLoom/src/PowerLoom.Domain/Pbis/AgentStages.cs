using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Domain.Pbis;

// The PBI pipeline's stages, in order, one per task type (user decision 2026-10-13: there are task types, not agent
// types). Any enabled agent whose `handles` lists a type takes its tasks; other task types (docs, review) have no stage.
public static class AgentStages
{
    private const string AgentPrefix = "agent:";

    /// <summary>The agent id of "any agent that takes the type", e.g. on a schedule by task type.</summary>
    public const string AnyAgentId = "*";

    /// <summary>A task for any agent that takes its type; `agent:&lt;id&gt;` pins one agent.</summary>
    public const string AnyAgent = AgentPrefix + AnyAgentId;

    /// <summary>The stages in pipeline order.</summary>
    public static readonly IReadOnlyList<AgentStage> Pipeline =
    [
        new(ItemKinds.Refinement, "RT", PipelineStatus.Refining, PipelineStatus.ReadyForRefinement, "Refine the PBI"),
        new(ItemKinds.Research, "AT", PipelineStatus.Researching, PipelineStatus.NeedsResearch, "Research the PBI"),
        new(ItemKinds.Planning, "DT", PipelineStatus.Designing, PipelineStatus.ReadyForDesign, "Plan the implementation"),
        new(ItemKinds.Test, "TT", PipelineStatus.Testing, PipelineStatus.ReadyForTest, "Test the PBI"),
    ];

    public static string AssigneeOf(string agentId) => $"{AgentPrefix}{agentId}";

    public static string? AgentIdOf(string assignee) => assignee.StartsWith(AgentPrefix, StringComparison.Ordinal) ? assignee[AgentPrefix.Length..] : null;

    public static bool IsAgentTask(string assignee) => assignee.StartsWith(AgentPrefix, StringComparison.Ordinal);

    /// <summary>The kind a task of this type counts as in the pipeline: a design task from before planning replaced the design agent is a planning task.</summary>
    public static string StageKindOf(string kind) => kind == ItemKinds.Design ? ItemKinds.Planning : kind;

    /// <summary>The pipeline stage of a task type; null for types without one.</summary>
    public static AgentStage? StageOfKind(string kind) => Pipeline.FirstOrDefault(stage => stage.Kind == StageKindOf(kind));

    /// <summary>The id prefix of a PBI task of this type; null for types that take no PBI.</summary>
    public static string? PbiPrefixOf(string kind) => StageOfKind(kind)?.Prefix;

    /// <summary>Who works on an agent task, for messages: the pinned agent, or any agent taking its type.</summary>
    public static string WorkerOf(LocalItem task) => task.Assignee == AnyAgent ? $"any agent taking {task.Kind} tasks" : AgentIdOf(task.Assignee) ?? task.Assignee;
}
