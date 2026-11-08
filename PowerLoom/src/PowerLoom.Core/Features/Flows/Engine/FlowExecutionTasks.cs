using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Flows.Engine;

// The tasks of one execution: every item carrying its id (the engine's node tasks and what agents created inside it),
// and the task that stands for each node. A node's task carries the node's key (data.key = "<execution>:<node>"): the
// engine made it for a start node, an agent's hand-off for a node it calls (packages/agents commitCreatedTasks). A node
// fed only by optional edges whose task has no key (an older execution's) is stood for by the task an upstream agent
// created for it: the first task of the node's kind whose parent is a task of one of the node's optional predecessors.
public sealed class FlowExecutionTasks
{
    private FlowExecutionTasks(List<LocalItem> all, Dictionary<string, LocalItem> byNode, HashSet<string> engineTaskIds)
    {
        All = all;
        ByNode = byNode;
        EngineTaskIds = engineTaskIds;
    }

    public IReadOnlyList<LocalItem> All { get; }

    public IReadOnlyDictionary<string, LocalItem> ByNode { get; }

    /// <summary>The ids of the tasks that carry a node's key (one per node): the nodes' own tasks.</summary>
    public IReadOnlySet<string> EngineTaskIds { get; }

    public LocalItem? Of(string nodeId) => ByNode.GetValueOrDefault(nodeId);

    public bool IsEngineTask(LocalItem task) => EngineTaskIds.Contains(task.Id);

    // Deleted tasks are loaded too: a deleted node task still stands for its node (the execution fails on it), or the
    // engine would create the node's task again and meet the unique key.
    public static async Task<FlowExecutionTasks> LoadAsync(PowerLoomDbContext db, FlowExecution execution, FlowGraph graph, CancellationToken cancellation)
    {
        var all = await ItemsOf(db, execution.Id).ToListAsync(cancellation);
        var byNode = new Dictionary<string, LocalItem>();
        var engineTaskIds = new HashSet<string>();

        foreach (var node in graph.AgentNodes)
        {
            var own = all.FirstOrDefault(task => KeyOf(task) == FlowTaskData.KeyOf(execution.Id, node.Id));

            if (own is null)
                continue;

            byNode[node.Id] = own;
            engineTaskIds.Add(own.Id);
        }

        foreach (var node in graph.AgentNodes.Where(node => !byNode.ContainsKey(node.Id) && graph.IsOptionalOnly(node.Id)))
        {
            var parents = graph.OptionalPredecessors(node.Id).Select(pred => byNode.GetValueOrDefault(pred.Id)?.Id).OfType<string>().ToHashSet();
            var attributed = all.Where(task => task.Status != ItemStatus.Deleted && task.Kind == node.Kind && task.ParentId is not null && parents.Contains(task.ParentId) && !engineTaskIds.Contains(task.Id)).OrderBy(task => task.CreatedAt).ThenBy(task => task.Id).FirstOrDefault();

            if (attributed is not null)
                byNode[node.Id] = attributed;
        }

        return new FlowExecutionTasks(all, byNode, engineTaskIds);
    }

    // Tracked: the caller may close them (a cancel). Deleted items are left out: there is nothing to cancel.
    public static Task<List<LocalItem>> LoadAllAsync(PowerLoomDbContext db, string executionId, CancellationToken cancellation)
    {
        return ItemsOf(db, executionId).Where(task => task.Status != ItemStatus.Deleted).ToListAsync(cancellation);
    }

    private static IOrderedQueryable<LocalItem> ItemsOf(PowerLoomDbContext db, string executionId)
    {
        return db.LocalItems.FromSql($"select * from local_item where data->>'flowExecutionId' = {executionId}").OrderBy(task => task.CreatedAt).ThenBy(task => task.Id);
    }

    public static async Task<Dictionary<string, int>> RunCountsAsync(PowerLoomDbContext db, IEnumerable<string> taskIds, CancellationToken cancellation)
    {
        var ids = taskIds.ToArray();

        if (ids.Length == 0)
            return [];

        var counts = await db.AgentRuns.AsNoTracking().Where(run => run.ItemId != null && ids.Contains(run.ItemId)).GroupBy(run => run.ItemId!).Select(group => new { Id = group.Key, Count = group.Count() }).ToListAsync(cancellation);

        return counts.ToDictionary(row => row.Id, row => row.Count);
    }

    public static bool IsClosed(ItemStatus status) => status is ItemStatus.Done or ItemStatus.Cancelled or ItemStatus.Answered or ItemStatus.Dismissed or ItemStatus.Deleted;

    private static string? KeyOf(LocalItem task) => ItemData.StringOf(task.Data, FlowTaskData.Key);
}
