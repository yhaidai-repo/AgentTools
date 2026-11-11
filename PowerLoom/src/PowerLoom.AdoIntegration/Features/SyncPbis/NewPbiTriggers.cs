using Microsoft.EntityFrameworkCore;
using PowerLoom.AdoIntegration.Client;
using PowerLoom.Contracts;
using PowerLoom.Features.Flows;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.AdoIntegration.Features.SyncPbis;

// `ado.newPbi` (user decisions 2026-11-09 and 2026-11-11): the one trigger for new work. It fires once per PBI when the PBI first comes
// into PowerLoom's scope: through a new ADO Task assigned to the user in the sprint (which brings its parent PBI), a mail import, or
// as a new PBI itself; the target is the PBI. A PBI that fired doesn't fire again for its next Task. Events are always published (a
// flow that listens runs, otherwise the event is only recorded), and no agent task is queued. Child items and bugs go the bug way
// (BugBatchStarter). Which PBIs are new: those not recorded yet, and only PBIs from Azure DevOps: a PBI or bug PowerLoom created
// itself never raises it (leak 2 of the isolation plan; a bug reported in PowerLoom has its own event). The first run of a vault seeds
// every PBI there is as seen, except the ones the mail import is raising just then, so nothing fires for old ones and the
// import's own PBI is not swallowed.
public sealed class NewPbiTriggers(PowerLoomDbContext db, SyncTriggerPublisher triggers)
{
    public const string SeededSetting = "newPbiTriggerSeeded";

    private const int MaxPerRun = 50;

    // After a sync of the vault; the PBIs whose event was published.
    public async Task<IReadOnlyCollection<int>> RunAsync(string vault, CancellationToken cancellation)
    {
        if (await SeedFirstAsync(vault, [], cancellation))
            return [];

        return await RaiseAsync(vault, await FreshQuery(vault).Select(item => item.AdoId).Take(MaxPerRun).ToListAsync(cancellation), cancellation);
    }

    // The PBIs among `adoIds` that are new: the mail import's, which can't wait for the next sync. Those whose event was published.
    public async Task<IReadOnlyCollection<int>> RaiseAsync(string vault, IReadOnlyCollection<int> adoIds, CancellationToken cancellation)
    {
        await SeedFirstAsync(vault, adoIds, cancellation);

        var fresh = await FreshQuery(vault).Where(item => adoIds.Contains(item.AdoId)).Select(item => new { item.AdoId, item.Title }).ToListAsync(cancellation);
        var raised = fresh.Select(item => new SyncTriggerRaised(vault, FlowTriggers.NewPbi, item.AdoId.ToString(), new SyncTriggerPayload(item.Title, "", PbiId: item.AdoId))).ToList();

        return (await triggers.PublishUnrecordedAsync(raised, cancellation)).Select(published => published.Payload.PbiId!.Value).ToList();
    }

    // PBIs (not child items, not bugs) the sync mirrored and nobody has prepared, with no `ado.newPbi` recorded.
    private IQueryable<WorkItem> FreshQuery(string vault)
    {
        return db.WorkItems.AsNoTracking().Where(item => item.Vault == vault && item.ParentId == null && item.Source == WorkItemSource.Ado && Wiql.PbiTypeNames.Contains(item.Type) && item.PipelineStatus == PipelineStatus.New
            && !db.Bugs.Any(bug => bug.WorkItemId == item.AdoId)
            && !db.FlowTriggerEvents.Any(raised => raised.Vault == vault && raised.Trigger == FlowTriggers.NewPbi && raised.SubjectKey == item.AdoId.ToString()))
            .OrderBy(item => item.AdoId);
    }

    // True when this call seeded.
    private async Task<bool> SeedFirstAsync(string vault, IReadOnlyCollection<int> except, CancellationToken cancellation)
    {
        if (await VaultSettings.ReadRawAsync(db, vault, SeededSetting, cancellation) is not null)
            return false;

        var exclude = except.ToArray();
        var types = Wiql.PbiTypeNames.ToArray();

        await db.Database.ExecuteSqlAsync($"""
            insert into flow_trigger_event (vault, "trigger", subject_key, payload, outcome)
            select vault, {FlowTriggers.NewPbi}, ado_id::text, jsonb_build_object('title', title, 'description', '', 'pbiId', ado_id), {FlowTriggerOutcomes.Seeded}
            from work_item
            where vault = {vault} and parent_id is null and type = any({types}) and not (ado_id = any({exclude}))
              and not exists (select 1 from bug where bug.work_item_id = work_item.ado_id)
            on conflict (vault, "trigger", subject_key) do nothing
            """, cancellation);
        await VaultSettings.SaveAsync(db, vault, SeededSetting, true, cancellation);

        return true;
    }
}
