using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows.Coordinator.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Flows.Coordinator;

// What waits in an Auto orchestrated execution that its Coordinator is shown: each open item for a person the execution's tasks raised (in
// the execution, or an access request of one of its tasks) and each of its agent tasks that is blocked. Findings, fact proposals and
// questions marked `blocking: false` hold nothing and are left out. An item counts as seen (data.coordinatorSeen, the run that was shown
// it) while that run goes and once it succeeded: it then wakes the entry no more, so what the Coordinator leaves for a person can't start
// it again and again. A run that ended any other way saw nothing, and the item wakes the entry again, within CoordinatorCaps.
public static class CoordinatorItems
{
    public static Task<List<LocalItem>> OpenAsync(PowerLoomDbContext db, CoordinatedExecution execution, CancellationToken cancellation)
    {
        return OpenItems(db, execution, unseenOnly: false).AsNoTracking().OrderBy(item => item.CreatedAt).ThenBy(item => item.Id).ToListAsync(cancellation);
    }

    public static async Task<List<CoordinatorUnseenItem>> UnseenAsync(PowerLoomDbContext db, CoordinatedExecution execution, CancellationToken cancellation)
    {
        var rows = await OpenItems(db, execution, unseenOnly: true).OrderBy(item => item.Id).Select(item => new { item.Id, item.Data }).ToListAsync(cancellation);

        return rows.Select(row => new CoordinatorUnseenItem(row.Id, ItemData.LongsOf(row.Data, ItemData.CoordinatorWakesKey))).ToList();
    }

    // Any item of the execution but the entry's own task, whatever its status: the Coordinator acts on nothing else. Its row is held
    // until the caller's transaction ends, so what is read of it stays true while the caller acts on it.
    public static async Task<LocalItem?> FindHeldAsync(PowerLoomDbContext db, CoordinatedExecution execution, string itemId, CancellationToken cancellation)
    {
        var rows = await db.LocalItems
            .FromSql($"select i.* from local_item i left join local_item parent on parent.id = i.parent_id where i.id = {itemId} and i.id <> {execution.EntryTaskId} and (i.flow_execution_id = {execution.ExecutionId} or (i.flow_execution_id is null and i.assignee = 'human' and parent.flow_execution_id = {execution.ExecutionId})) for update of i")
            .ToListAsync(cancellation);

        return rows.SingleOrDefault();
    }

    // The task an item was raised by: a person's item's parent task, or the task itself.
    public static string RaisedByOf(LocalItem item) => AgentStages.IsAgentTask(item.Assignee) ? item.Id : item.ParentId ?? item.Id;

    // Written in one statement on the current rows, so it changes nothing else of their data. What a successful run saw stays its: a later
    // run that fails must not make it new again.
    public static Task MarkSeenAsync(PowerLoomDbContext db, IReadOnlyList<string> itemIds, long runId, CancellationToken cancellation)
    {
        var ids = itemIds.ToArray();

        return db.Database.ExecuteSqlAsync($"""
            update local_item i set data = jsonb_set(coalesce(i.data, jsonb_build_object()), array['coordinatorSeen'], to_jsonb({runId}))
            where i.id = any({ids}) and not exists (select 1 from agent_run run where run.id = (i.data->>'coordinatorSeen')::bigint and run.outcome = 'success')
            """, cancellation);
    }

    private static IQueryable<LocalItem> OpenItems(PowerLoomDbContext db, CoordinatedExecution execution, bool unseenOnly)
    {
        return db.LocalItems.FromSql($"""
            select i.* from local_item i left join local_item parent on parent.id = i.parent_id
            where i.id <> {execution.EntryTaskId} and (
                (i.assignee = 'human' and i.kind <> 'finding' and i.status in ('open', 'in-progress') and i.data->'fact' is null
                    and not (i.kind = 'question' and coalesce(i.data->'blocking' = 'false'::jsonb, false))
                    and (i.flow_execution_id = {execution.ExecutionId} or (i.flow_execution_id is null and parent.flow_execution_id = {execution.ExecutionId})))
                or (i.assignee like 'agent:%' and i.status = 'blocked' and i.flow_execution_id = {execution.ExecutionId}))
                and (not {unseenOnly} or not exists (select 1 from agent_run run where run.id = (i.data->>'coordinatorSeen')::bigint and run.outcome in ('running', 'success')))
            """);
    }
}
