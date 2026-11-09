using Microsoft.EntityFrameworkCore;
using PowerLoom.AdoIntegration.Client;
using PowerLoom.Contracts;
using PowerLoom.Features.Flows;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.AdoIntegration.Features.SyncPbis;

// `ado.newPbi` (user decision 2026-11-09): a new PBI the vault got from the mail import or from the sync, assigned or not, for a
// vault whose ADO sync Flow handles; the target is the PBI. It replaces the mail import's automatic Prepare. Child items and bugs
// go the bug way (BugBatchStarter), and ADO Tasks are `ado.newTask`. Which PBIs are new: those not recorded yet. The first
// Flow-mode run seeds every PBI there is as seen, except the ones the mail import is raising just then, so nothing fires for old
// ones and the import's own PBI is not swallowed. A run of Management in between forgets the seed, so the first run after the switch
// back seeds again and the PBIs that arrived meanwhile don't fire (no burst of paid runs).
public sealed class NewPbiTriggers(PowerLoomDbContext db, SyncTriggerPublisher triggers)
{
    public const string SeededSetting = "newPbiTriggerSeeded";

    private const int MaxPerRun = 50;

    // After a sync of the vault; the count of events published.
    public async Task<int> RunAsync(string vault, CancellationToken cancellation)
    {
        if (!await triggers.IsFlowAsync(vault, SyncHandlerKinds.Ado, cancellation))
        {
            await VaultSettings.DeleteAsync(db, vault, SeededSetting, cancellation);

            return 0;
        }

        if (await SeedFirstAsync(vault, [], cancellation))
            return 0;

        return await RaiseAsync(vault, await FreshQuery(vault).Select(item => item.AdoId).Take(MaxPerRun).ToListAsync(cancellation), cancellation);
    }

    // The PBIs among `adoIds` that are new: the mail import's, which can't wait for the next sync.
    public async Task<int> RaiseAsync(string vault, IReadOnlyCollection<int> adoIds, CancellationToken cancellation)
    {
        await SeedFirstAsync(vault, adoIds, cancellation);

        var fresh = await FreshQuery(vault).Where(item => adoIds.Contains(item.AdoId)).Select(item => new { item.AdoId, item.Title }).ToListAsync(cancellation);
        var raised = fresh.Select(item => new SyncTriggerRaised(vault, FlowTriggers.NewPbi, item.AdoId.ToString(), new SyncTriggerPayload(item.Title, "", PbiId: item.AdoId))).ToList();

        return await triggers.PublishUnrecordedAsync(raised, cancellation);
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
