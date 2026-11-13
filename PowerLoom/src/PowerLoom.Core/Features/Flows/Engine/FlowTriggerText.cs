using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Flows.Engine;

// What the event that started an execution tells its start nodes beyond the PBI they work on (user decision 2026-11-09): a bug
// batch lists its bugs (id, title, repro steps) in the body of the start nodes' tasks, since the PBI is their parent. A new PBI is the PBI itself, and a
// pull request is the review task the run claims. A start over carries no event of its own: the event is the one of the
// execution it began from, however many start overs back, and the bugs the old execution found, which moved to the new one,
// are listed the same way.
public static class FlowTriggerText
{
    public const string BugsHeader = "Bugs found by";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static async Task<string?> ReadAsync(PowerLoomDbContext db, FlowExecution execution, CancellationToken cancellation)
    {
        var lines = new[] { await EventTextAsync(db, execution, cancellation), await BugsOfStartOverAsync(db, execution, cancellation) };

        return lines.Any(line => line is not null) ? string.Join(BugBatchText.Paragraphs, lines.OfType<string>()) : null;
    }

    // What the event itself says (the bugs of a batch); the first task of a run the event started carries it.
    public static string? EventText(TriggeredRun triggered) => TextOf(triggered.Trigger, triggered.SubjectKey, triggered.Payload);

    public static async Task<string?> EventTextAsync(PowerLoomDbContext db, FlowExecution execution, CancellationToken cancellation)
    {
        var eventId = await EventIdOfAsync(db, execution, cancellation);
        var raised = eventId is null ? null : await RaisedAsync(db, eventId.Value, cancellation);

        return raised is null ? null : TextOf(raised.Value.Trigger, raised.Value.SubjectKey, raised.Value.Payload);
    }

    // The event an execution came from: its own, or the one of the execution it started over (the first one back that has one).
    public static async Task<long?> EventIdOfAsync(PowerLoomDbContext db, FlowExecution execution, CancellationToken cancellation)
    {
        if (execution.TriggerEventId is not null || execution.StartedOverFrom is null)
            return execution.TriggerEventId;

        var ids = await db.Database.SqlQuery<long>($"""
            with recursive chain as (
                select started_over_from, trigger_event_id from flow_execution where id = {execution.StartedOverFrom}
                union all
                select e.started_over_from, e.trigger_event_id from flow_execution e join chain c on e.id = c.started_over_from where c.trigger_event_id is null
            )
            select trigger_event_id as "Value" from chain where trigger_event_id is not null
            """).ToListAsync(cancellation);

        return ids.Count == 0 ? null : ids[0];
    }

    public static async Task<(string Trigger, string SubjectKey, SyncTriggerPayload Payload)?> RaisedAsync(PowerLoomDbContext db, long eventId, CancellationToken cancellation)
    {
        var row = await db.FlowTriggerEvents.AsNoTracking().Where(candidate => candidate.Id == eventId).Select(candidate => new { candidate.Trigger, candidate.SubjectKey, candidate.Payload }).SingleOrDefaultAsync(cancellation);

        return row is null ? null : (row.Trigger, row.SubjectKey, JsonSerializer.Deserialize<SyncTriggerPayload>(row.Payload, Json)!);
    }

    // A task target's copy lists the bugs in its description, which every start node reads (the start hand-off carries it), so only
    // a PBI execution lists them here: in one place, not both.
    private static Task<string?> BugsOfStartOverAsync(PowerLoomDbContext db, FlowExecution execution, CancellationToken cancellation)
    {
        return execution.ItemId is null ? HandledBugsTextAsync(db, execution.Id, cancellation) : Task.FromResult<string?>(null);
    }

    // The bugs handled by the execution (bug.handled_execution_id), in the bug batches' wording; none for a run that has found none.
    public static async Task<string?> HandledBugsTextAsync(PowerLoomDbContext db, string executionId, CancellationToken cancellation)
    {
        var bugs = await db.Bugs.AsNoTracking().Where(bug => bug.HandledExecutionId == executionId).OrderBy(bug => bug.WorkItemId).Select(bug => new { bug.WorkItemId, bug.WorkItem.Title, bug.WorkItem.DescriptionMd }).ToListAsync(cancellation);

        return bugs.Count == 0 ? null : $"{BugsHeader} an earlier execution, now handled by this one:{BugBatchText.Paragraphs}{BugBatchText.Listing(bugs.Select(bug => (bug.WorkItemId, bug.Title, bug.DescriptionMd)))}";
    }

    private static string? TextOf(string trigger, string subjectKey, SyncTriggerPayload payload)
    {
        return trigger switch
        {
            FlowTriggers.FoldedNewTask => FoldedNewTaskText(subjectKey, payload),
            FlowTriggers.NewBug => BugsText(payload),
            _ => null,
        };
    }

    // An event of the folded trigger: a new ADO Task is no task of PowerLoom's, so its title and description travel in the start nodes' body.
    private static string FoldedNewTaskText(string adoId, SyncTriggerPayload payload)
    {
        var lines = new[] { $"New ADO Task {adoId} under PBI-{payload.PbiId}: {payload.Title}", payload.Description };

        return string.Join(BugBatchText.Paragraphs, lines.Where(line => !string.IsNullOrWhiteSpace(line)));
    }

    private static string? BugsText(SyncTriggerPayload payload)
    {
        if (payload.Bugs is not { Count: > 0 })
            return null;

        return $"New bug(s) under PBI-{payload.PbiId}:{BugBatchText.Paragraphs}{BugBatchText.Listing(payload.Bugs.Select(bug => (bug.AdoId, bug.Title, (string?)bug.Description)))}";
    }
}
