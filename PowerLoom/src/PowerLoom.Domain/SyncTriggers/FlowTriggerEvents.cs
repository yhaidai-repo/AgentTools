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

    // A claim that never finished (the message died) can be taken again after this long.
    public const int ClaimStaleMinutes = 5;

    // The id of the occurrence this message runs: a new record, or the existing one when it is still pending, waiting, failed or partial (a
    // retried message resumes it: the flows that started stay started, FlowTriggerRuns), or whose claim went stale. Null when it was
    // handled before or another message holds it. The claim is one conditional write (outcome `running`), so two messages for the
    // same event, or two syncs racing for the same occurrence, can't both win.
    public static async Task<long?> ClaimAsync(PowerLoomDbContext db, SyncTriggerRaised raised, CancellationToken cancellation)
    {
        return await RecordClaimedAsync(db, raised, cancellation) ?? await ResumeAsync(db, raised, cancellation);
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

    // The events (all of one vault and trigger) not recorded yet, in one statement; those recorded before are left as they are.
    public static Task RecordManyAsync(PowerLoomDbContext db, IReadOnlyList<SyncTriggerRaised> events, string outcome, CancellationToken cancellation)
    {
        if (events.Count == 0)
            return Task.CompletedTask;

        var keys = events.Select(raised => raised.SubjectKey).ToArray();
        var payloads = events.Select(raised => JsonSerializer.Serialize(raised.Payload, Json)).ToArray();

        return db.Database.ExecuteSqlAsync($"""
            insert into flow_trigger_event (vault, "trigger", subject_key, payload, outcome)
            select {events[0].Vault}, {events[0].Trigger}, key, payload::jsonb, {outcome}
            from unnest({keys}, {payloads}) as recorded(key, payload)
            on conflict (vault, "trigger", subject_key) do nothing
            """, cancellation);
    }

    public static Task FinishAsync(PowerLoomDbContext db, long id, string outcome, string? detail, CancellationToken cancellation)
    {
        return db.FlowTriggerEvents.Where(row => row.Id == id).ExecuteUpdateAsync(set => set
            .SetProperty(row => row.Outcome, outcome)
            .SetProperty(row => row.Detail, detail)
            .SetProperty(row => row.WaitingFor, (string?)null)
            .SetProperty(row => row.WaitingSince, (DateTime?)null), cancellation);
    }

    // The wait counts from the first time the event waited, whichever execution holds the PBI now.
    public static Task WaitAsync(PowerLoomDbContext db, long id, string? holderId, string detail, CancellationToken cancellation)
    {
        var now = DateTime.UtcNow;

        return db.FlowTriggerEvents.Where(row => row.Id == id).ExecuteUpdateAsync(set => set
            .SetProperty(row => row.Outcome, FlowTriggerOutcomes.Waiting)
            .SetProperty(row => row.Detail, detail)
            .SetProperty(row => row.WaitingFor, holderId)
            .SetProperty(row => row.WaitingSince, row => row.WaitingSince ?? now), cancellation);
    }

    public static Task<DateTime?> WaitingSinceAsync(PowerLoomDbContext db, long id, CancellationToken cancellation)
    {
        return db.FlowTriggerEvents.AsNoTracking().Where(row => row.Id == id).Select(row => row.WaitingSince).SingleAsync(cancellation);
    }

    // Gives a claim back (pending) when its message failed before writing an outcome, so the retry resumes the event. An event that has
    // an outcome already is left as it is.
    public static Task ReleaseAsync(PowerLoomDbContext db, long id, CancellationToken cancellation)
    {
        return db.FlowTriggerEvents.Where(row => row.Id == id && row.Outcome == FlowTriggerOutcomes.Running)
            .ExecuteUpdateAsync(set => set.SetProperty(row => row.Outcome, FlowTriggerOutcomes.Pending).SetProperty(row => row.ClaimedAt, (DateTime?)null), cancellation);
    }

    // The subject keys among `keys` already recorded for the trigger in the vault.
    public static async Task<HashSet<string>> RecordedAsync(PowerLoomDbContext db, string vault, string trigger, IReadOnlyCollection<string> keys, CancellationToken cancellation)
    {
        var recorded = await db.FlowTriggerEvents.AsNoTracking().Where(row => row.Vault == vault && row.Trigger == trigger && keys.Contains(row.SubjectKey)).Select(row => row.SubjectKey).ToListAsync(cancellation);

        return recorded.ToHashSet();
    }

    private static async Task<long?> RecordClaimedAsync(PowerLoomDbContext db, SyncTriggerRaised raised, CancellationToken cancellation)
    {
        var payload = JsonSerializer.Serialize(raised.Payload, Json);
        var inserted = await db.Database.SqlQuery<long>($"""
            insert into flow_trigger_event (vault, "trigger", subject_key, payload, outcome, claimed_at)
            values ({raised.Vault}, {raised.Trigger}, {raised.SubjectKey}, {payload}::jsonb, {FlowTriggerOutcomes.Running}, now())
            on conflict (vault, "trigger", subject_key) do nothing
            returning id as "Value"
            """).ToListAsync(cancellation);

        return inserted.Count == 0 ? null : inserted[0];
    }

    private static async Task<long?> ResumeAsync(PowerLoomDbContext db, SyncTriggerRaised raised, CancellationToken cancellation)
    {
        var resumable = new[] { FlowTriggerOutcomes.Pending, FlowTriggerOutcomes.Waiting, FlowTriggerOutcomes.Failed, FlowTriggerOutcomes.Partial };
        var claimed = await db.Database.SqlQuery<long>($"""
            update flow_trigger_event
            set outcome = {FlowTriggerOutcomes.Running}, claimed_at = now()
            where vault = {raised.Vault} and "trigger" = {raised.Trigger} and subject_key = {raised.SubjectKey}
              and (outcome = any({resumable}) or (outcome = {FlowTriggerOutcomes.Running} and claimed_at < now() - make_interval(mins => {ClaimStaleMinutes})))
            returning id as "Value"
            """).ToListAsync(cancellation);

        return claimed.Count == 0 ? null : claimed[0];
    }
}
