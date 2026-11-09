using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Persistence;

namespace PowerLoom.Domain.SyncTriggers;

// The record of what the syncs raised for the flows (`flow_trigger_event`): an occurrence is recorded once per vault,
// trigger and subject key, so a sync that sees the same thing again (a PR on every run) starts nothing twice.
public static class FlowTriggerEvents
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    // The id of the occurrence to run: a new record, or the existing one when it is still pending or failed (a retried message
    // resumes it: the flows that started stay started, FlowTriggerRuns). Null when it was handled before. The unique key
    // decides, so two syncs racing for the same occurrence can't both win.
    public static async Task<long?> ClaimAsync(PowerLoomDbContext db, SyncTriggerRaised raised, CancellationToken cancellation)
    {
        return await RecordAsync(db, raised, FlowTriggerOutcomes.Pending, cancellation) ?? await ResumableAsync(db, raised, cancellation);
    }

    // The id of the new record, or null when the occurrence was recorded before.
    public static async Task<long?> RecordAsync(PowerLoomDbContext db, SyncTriggerRaised raised, string outcome, CancellationToken cancellation)
    {
        var payload = JsonSerializer.Serialize(raised.Payload, Json);
        var inserted = await db.Database.SqlQuery<long>($"""
            insert into flow_trigger_event (vault, "trigger", subject_key, payload, outcome)
            values ({raised.Vault}, {raised.Trigger}, {raised.SubjectKey}, {payload}::jsonb, {outcome})
            on conflict (vault, "trigger", subject_key) do nothing
            returning id as "Value"
            """).ToListAsync(cancellation);

        return inserted.Count == 0 ? null : inserted[0];
    }

    public static Task FinishAsync(PowerLoomDbContext db, long id, string outcome, string? detail, CancellationToken cancellation)
    {
        return db.FlowTriggerEvents.Where(row => row.Id == id).ExecuteUpdateAsync(set => set.SetProperty(row => row.Outcome, outcome).SetProperty(row => row.Detail, detail), cancellation);
    }

    // The subject keys among `keys` already recorded for the trigger in the vault.
    public static async Task<HashSet<string>> RecordedAsync(PowerLoomDbContext db, string vault, string trigger, IReadOnlyCollection<string> keys, CancellationToken cancellation)
    {
        var recorded = await db.FlowTriggerEvents.AsNoTracking().Where(row => row.Vault == vault && row.Trigger == trigger && keys.Contains(row.SubjectKey)).Select(row => row.SubjectKey).ToListAsync(cancellation);

        return recorded.ToHashSet();
    }

    // Counted as seen without firing, in one statement: the ADO Tasks of the sync's scope that were there before the vault's task
    // detection began (key, title and top-level PBI of each).
    public static Task SeedAsync(PowerLoomDbContext db, string vault, string trigger, IReadOnlyList<(string Key, string Title, int? PbiId)> seen, CancellationToken cancellation)
    {
        var keys = seen.Select(item => item.Key).ToArray();
        var titles = seen.Select(item => item.Title).ToArray();
        var pbis = seen.Select(item => item.PbiId).ToArray();

        return db.Database.ExecuteSqlAsync($"""
            insert into flow_trigger_event (vault, "trigger", subject_key, payload, outcome)
            select {vault}, {trigger}, seen.key, jsonb_build_object('title', seen.title, 'description', '', 'pbiId', seen.pbi), {FlowTriggerOutcomes.Seeded}
            from unnest({keys}, {titles}, {pbis}) as seen(key, title, pbi)
            on conflict (vault, "trigger", subject_key) do nothing
            """, cancellation);
    }

    private static async Task<long?> ResumableAsync(PowerLoomDbContext db, SyncTriggerRaised raised, CancellationToken cancellation)
    {
        return await db.FlowTriggerEvents.AsNoTracking()
            .Where(row => row.Vault == raised.Vault && row.Trigger == raised.Trigger && row.SubjectKey == raised.SubjectKey && (row.Outcome == FlowTriggerOutcomes.Pending || row.Outcome == FlowTriggerOutcomes.Failed || row.Outcome == FlowTriggerOutcomes.Partial))
            .Select(row => (long?)row.Id)
            .FirstOrDefaultAsync(cancellation);
    }
}
