using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Flows.Engine;

// The tasks of one execution: every item carrying its id but its findings (a finding belongs to the execution without holding it
// open or being cancelled with it): the engine's node tasks and what agents created inside it,
// and the task that stands for each node. A node's task carries the node's key (data.key = "<execution>:<node>"): the
// engine made it for a start node, an agent's hand-off for a node it calls (packages/agents commitCreatedTasks). A node
// fed only by optional edges whose task has no key (an older execution's) is stood for by the task an upstream agent
// created for it: the first task of the node's kind whose parent is a task of one of the node's optional predecessors.
// A node in a loop (FlowLoops) has a task per round: round 1 under the plain key, round n under "<key>:r<n>". The task that
// stands for the node is its latest round's; the others are the node's history (RoundTasksOf).
public sealed class FlowExecutionTasks
{
    private readonly Dictionary<string, List<RoundTask>> _rounds;

    private FlowExecutionTasks(List<LocalItem> all, Dictionary<string, LocalItem> byNode, HashSet<string> engineTaskIds, Dictionary<string, List<RoundTask>> rounds)
    {
        All = all;
        ByNode = byNode;
        EngineTaskIds = engineTaskIds;
        _rounds = rounds;
    }

    public IReadOnlyList<LocalItem> All { get; }

    public IReadOnlyDictionary<string, LocalItem> ByNode { get; }

    /// <summary>The ids of the tasks that carry a node's key (one per node): the nodes' own tasks.</summary>
    public IReadOnlySet<string> EngineTaskIds { get; }

    public LocalItem? Of(string nodeId) => ByNode.GetValueOrDefault(nodeId);

    public bool IsEngineTask(LocalItem task) => EngineTaskIds.Contains(task.Id);

    /// <summary>Every round's task of the node, round 1 first; empty when it has none.</summary>
    public IReadOnlyList<RoundTask> RoundTasksOf(string nodeId) => _rounds.GetValueOrDefault(nodeId) ?? [];

    // Deleted tasks are loaded too: a deleted node task still stands for its node (the execution fails on it), or the
    // engine would create the node's task again and meet the unique key.
    public static async Task<FlowExecutionTasks> LoadAsync(PowerLoomDbContext db, FlowExecution execution, FlowGraph graph, CancellationToken cancellation)
    {
        var all = await ItemsOf(db, execution.Id).ToListAsync(cancellation);
        var byNode = new Dictionary<string, LocalItem>();
        var engineTaskIds = new HashSet<string>();
        var rounds = new Dictionary<string, List<RoundTask>>();

        foreach (var node in graph.AgentNodes)
        {
            var own = RoundTasksOf(all, execution.Id, node.Id);

            if (own.Count == 0)
                continue;

            rounds[node.Id] = own;
            byNode[node.Id] = own[^1].Task;
            own.ForEach(round => engineTaskIds.Add(round.Task.Id));
        }

        foreach (var node in graph.AgentNodes.Where(node => !byNode.ContainsKey(node.Id) && graph.IsOptionalOnly(node.Id)))
        {
            var parents = graph.OptionalPredecessors(node.Id).Select(pred => byNode.GetValueOrDefault(pred.Id)?.Id).OfType<string>().ToHashSet();
            var attributed = all.Where(task => task.Status != ItemStatus.Deleted && task.Kind == node.Kind && task.ParentId is not null && parents.Contains(task.ParentId) && !engineTaskIds.Contains(task.Id)).OrderBy(task => task.CreatedAt).ThenBy(task => task.Id).FirstOrDefault();

            if (attributed is not null)
                byNode[node.Id] = attributed;
        }

        return new FlowExecutionTasks(all, byNode, engineTaskIds, rounds);
    }

    private static List<RoundTask> RoundTasksOf(List<LocalItem> all, string executionId, string nodeId)
    {
        return all
            .Select(task => new RoundTask(FlowTaskData.RoundOfKey(KeyOf(task), executionId, nodeId) ?? 0, task))
            .Where(round => round.Round > 0)
            .OrderBy(round => round.Round)
            .ThenBy(round => round.Task.CreatedAt)
            .ToList();
    }

    // Tracked: the caller may close them (a cancel). Deleted items are left out: there is nothing to cancel.
    public static Task<List<LocalItem>> LoadAllAsync(PowerLoomDbContext db, string executionId, CancellationToken cancellation)
    {
        return ItemsOf(db, executionId).Where(task => task.Status != ItemStatus.Deleted).ToListAsync(cancellation);
    }

    private static IOrderedQueryable<LocalItem> ItemsOf(PowerLoomDbContext db, string executionId)
    {
        return db.LocalItems.FromSql($"select * from local_item where flow_execution_id = {executionId} and kind <> 'finding'").OrderBy(task => task.CreatedAt).ThenBy(task => task.Id);
    }

    public static async Task<Dictionary<string, int>> RunCountsAsync(PowerLoomDbContext db, IEnumerable<string> taskIds, CancellationToken cancellation)
    {
        var ids = taskIds.ToArray();

        if (ids.Length == 0)
            return [];

        var counts = await db.AgentRuns.AsNoTracking().Where(run => run.ItemId != null && ids.Contains(run.ItemId)).GroupBy(run => run.ItemId!).Select(group => new { Id = group.Key, Count = group.Count() }).ToListAsync(cancellation);

        return counts.ToDictionary(row => row.Id, row => row.Count);
    }

    public static readonly ItemStatus[] ClosedStatuses = [ItemStatus.Done, ItemStatus.Cancelled, ItemStatus.Answered, ItemStatus.Dismissed, ItemStatus.Deleted];

    public static bool IsClosed(ItemStatus status) => ClosedStatuses.Contains(status);

    public const string NoHolds = "[]";

    // An open task of an agent with no hold on it: the dispatcher has not found a reason to keep it, so it waits only for the agent to be
    // dispatched (a free runner slot, a retry). A task a check holds carries its reasons, and a person's task is not the dispatcher's.
    public static bool WaitsForDispatch(LocalItem task) => task.Status == ItemStatus.Open && task.HeldBy == NoHolds && AgentStages.AgentIdOf(task.Assignee) is not null;

    private static string? KeyOf(LocalItem task) => ItemData.StringOf(task.Data, FlowTaskData.Key);
}
