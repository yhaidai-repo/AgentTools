using System.Text.Json;
using System.Text.Json.Nodes;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Flows.Engine;

// What a flow task carries in `local_item.data` (PowerLoom Flow phase 2; its execution is the column `flow_execution_id`): the node it belongs to, the flow
// and version it was cut from, and the key that makes creating it idempotent (the unique index on (pbi_id, data->>'key'),
// as a schedule's tasks use it). A task an agent creates inside an execution for a node its own node calls is that node's
// task and carries the key too (packages/agents commitCreatedTasks); any other task it creates inherits the execution
// and flowNodeId from its parent, without a key.
public static class FlowTaskData
{
    public const string NodeId = "flowNodeId";
    public const string FlowId = FlowTasks.FlowId;
    public const string FlowVersion = "flowVersion";
    public const string Key = "key";
    public const string Round = "flowRound";
    public const string Repos = "repos";
    public const string CreatedBy = "flow";
    public const string ReadsReview = "readsReview";
    public const string StartedOverFrom = "startedOverFrom";
    public const string Mail = "mail";

    // The task's coordination record and wake-up marks belong to the execution that wrote them, so a claim drops them with that execution's
    // markers.
    private static readonly string[] MarkerKeys = [NodeId, FlowId, FlowVersion, Key, Round, ReadsReview, StartedOverFrom, ItemData.CoordinationKey, ItemData.CoordinatorSeenKey, ItemData.CoordinatorWakesKey, ItemData.CoordinatorEntryWakesKey];

    private const int TitleMax = 120;
    private const string CustomPrefix = "XT";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    // Built-in kinds without a pipeline stage keep the prefix the Tasks page gives them; a kind of an agent's own is XT.
    private static readonly Dictionary<string, string> Prefixes = new() { [ItemKinds.Docs] = "WT", [ItemKinds.VaultReview] = "VR" };

    // Round 1 keeps the plain key (every flow task made before loops has it); a later round of a loop's node adds ":r<round>".
    public static string KeyOf(string executionId, string nodeId, int round = 1) => round <= 1 ? $"{executionId}:{nodeId}" : $"{executionId}:{nodeId}:r{round}";

    /// <summary>The round a key stands for in the node's key family ("FX-1:review" is round 1, "FX-1:review:r2" round 2); null when the key is another node's.</summary>
    public static int? RoundOfKey(string? key, string executionId, string nodeId)
    {
        var plain = KeyOf(executionId, nodeId);

        if (key == plain)
            return 1;

        var later = key is not null && key.StartsWith($"{plain}:r", StringComparison.Ordinal) ? key[(plain.Length + 2)..] : null;

        return int.TryParse(later, out var round) && round >= 2 && later == round.ToString() ? round : null;
    }

    /// <summary>The round a task of a loop's node carries (1 when it has none).</summary>
    public static int RoundOf(string? data) => ItemData.IntOf(data, Round) ?? 1;

    public static string? NodeIdOf(string? data) => ItemData.StringOf(data, NodeId);

    /// <summary>The mail the task was made from; null for a task that didn't come from one.</summary>
    public static MailTaskSource? MailSourceOf(string? data) => ItemData.Has(data, Mail) ? JsonNode.Parse(data!)![Mail]!.Deserialize<MailTaskSource>(Json) : null;

    public static string PrefixOf(string kind) => AgentStages.PbiPrefixOf(kind) ?? (Prefixes.TryGetValue(kind, out var prefix) ? prefix : CustomPrefix);

    public static string Serialize(FlowExecution execution, FlowNodeInput node, RunConfig runConfig, IReadOnlyList<string> dependsOn, IReadOnlyList<string> repos, int? round = null, JsonElement? runModel = null)
    {
        var data = Markers(execution, node, runConfig, round);

        data["depth"] = 0;
        data["dependsOn"] = dependsOn;
        data["createdBy"] = CreatedBy;

        if (repos.Count > 0)
            data[Repos] = repos;

        if (runModel is not null)
            data[RunModels.Key] = runModel;

        return JsonSerializer.Serialize(data, Json);
    }

    // What makes a task the node's task: the execution and node, the flow and version, and the key the engine finds it by;
    // with the run config the flow sets for the node. A node in a loop carries its round, and a later round its own key.
    public static string MarkersJson(FlowExecution execution, FlowNodeInput node, RunConfig runConfig, int? round = null) => JsonSerializer.Serialize(Markers(execution, node, runConfig, round), Json);

    // What a claim of a task that ran in an execution before drops before it writes its markers, so none of the old run's survives. A start
    // over's copy brings its own startedOverFrom, which stays.
    public static string[] KeysDroppedByClaim(FlowExecution execution) => [.. MarkerKeys.Where(key => execution.StartedOverFrom is null || key != StartedOverFrom), ItemData.WaivedItemsKey];

    private static Dictionary<string, object?> Markers(FlowExecution execution, FlowNodeInput node, RunConfig runConfig, int? round)
    {
        var markers = new Dictionary<string, object?>
        {
            [NodeId] = node.Id,
            [FlowId] = execution.FlowId,
            [FlowVersion] = execution.FlowVersion,
            [Key] = KeyOf(execution.Id, node.Id, round ?? 1),
            [RunConfigs.Key] = RunConfigs.ToElement(runConfig),
        };

        if (round is not null)
            markers[Round] = round;

        // The implementation agent reads the plan review itself and hands changes back to planning (HandoffGates lets a
        // review that asked for changes through to a task marked so).
        if (node.Kind == ItemKinds.Implement)
            markers[ReadsReview] = true;

        return markers;
    }

    // The node's title with its placeholders filled: {kind}, {agent}, {flow}, {pbi} (PBI-<id>, or nothing) and {target}
    // (the PBI the flow runs for when there is one, else the task).
    public static string TitleOf(FlowNodeInput node, string flowName, string target, int? pbiId)
    {
        var title = (node.Title ?? node.Kind ?? node.Id)
            .Replace("{kind}", node.Kind ?? "", StringComparison.OrdinalIgnoreCase)
            .Replace("{agent}", node.Agent ?? "", StringComparison.OrdinalIgnoreCase)
            .Replace("{flow}", flowName, StringComparison.OrdinalIgnoreCase)
            .Replace("{pbi}", pbiId is null ? "" : $"PBI-{pbiId}", StringComparison.OrdinalIgnoreCase)
            .Replace("{target}", target, StringComparison.OrdinalIgnoreCase)
            .Trim();

        return title.Length <= TitleMax ? title : title[..TitleMax];
    }

    // What the flow runs for, as the tasks name it: the PBI when there is one, else the target task (or the execution, from before
    // flows ran tasks only).
    public static string TargetOf(FlowExecution execution, int? pbiId) => pbiId is null ? execution.ItemId ?? execution.Id : PbiLabelOf(pbiId, execution.Id);

    public static string PbiLabelOf(int? pbiId, string fallback) => pbiId is null ? fallback : $"PBI-{pbiId}";

    public static string StepText(string title, string flowName, string? executionId, string target)
    {
        var execution = executionId is null ? "" : $" ({executionId})";

        return $"Step \"{title}\" of flow \"{flowName}\"{execution} for {target}.";
    }
}
