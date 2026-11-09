using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Flows.Engine;

// What the event that started an execution tells its start nodes beyond the PBI they work on (user decision 2026-11-09): a
// new ADO Task is not a task of PowerLoom's, so its title and description travel in the body of the start nodes' tasks; a bug
// batch lists its bugs (id, title, repro steps) the same way, since the PBI is their parent. A new PBI is the PBI itself, and a
// pull request is the review task the run claims.
public static class FlowTriggerText
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static async Task<string?> ReadAsync(PowerLoomDbContext db, FlowExecution execution, CancellationToken cancellation)
    {
        if (execution.TriggerEventId is null)
            return null;

        var raised = await db.FlowTriggerEvents.AsNoTracking().Where(row => row.Id == execution.TriggerEventId).Select(row => new { row.Trigger, row.SubjectKey, row.Payload }).SingleOrDefaultAsync(cancellation);

        return raised is null ? null : TextOf(raised.Trigger, raised.SubjectKey, JsonSerializer.Deserialize<SyncTriggerPayload>(raised.Payload, Json)!);
    }

    private static string? TextOf(string trigger, string subjectKey, SyncTriggerPayload payload)
    {
        return trigger switch
        {
            FlowTriggers.NewTask => NewTaskText(subjectKey, payload),
            FlowTriggers.NewBug => BugsText(payload),
            _ => null,
        };
    }

    private static string NewTaskText(string adoId, SyncTriggerPayload payload)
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
