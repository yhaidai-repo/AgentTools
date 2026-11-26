using Microsoft.EntityFrameworkCore;
using PowerLoom.AdoIntegration.Features.SyncPbis.Models;
using PowerLoom.AdoIntegration.Settings;
using PowerLoom.Domain.Pbis;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using PowerLoom.Persistence.Settings;
using System.Text.Json;

namespace PowerLoom.AdoIntegration.Features.SyncPbis;

// Mirrors work items into `work_item`; their notes follow from DiscussionSync, after the sync.
public sealed class WorkItemStore(PowerLoomDbContext db, AdoSettingsStore settings)
{
    private const string Actor = "sync";

    // Returns the items whose mirror changed.
    public async Task<int> UpsertAsync(string vault, long runId, IEnumerable<MappedWorkItem> items, CancellationToken cancellation)
    {
        var changed = 0;

        foreach (var item in items)
            changed += await UpsertAsync(vault, runId, item, cancellation) ? 1 : 0;

        return changed;
    }

    public async Task<bool> UpsertAsync(string vault, long runId, MappedWorkItem item, CancellationToken cancellation)
    {
        var existing = await db.WorkItems.SingleOrDefaultAsync(row => row.AdoId == item.AdoId, cancellation);

        if (existing is null)
        {
            await InsertAsync(vault, runId, item, await ParentInPowerLoomAsync(vault, item, cancellation), cancellation);

            return true;
        }

        if (existing.Rev == item.Rev && (existing.ExtraFieldsMd is null || existing.AttachedFiles is null))
            return await AddLateFieldsAsync(existing, item, cancellation);

        if (existing.Rev == item.Rev)
            return await LinkArrivedParentAsync(vault, existing, item, cancellation);

        await UpdateAsync(vault, runId, existing, item, cancellation);

        return true;
    }

    // A work item a pull request comment links, new to PowerLoom: under ADO's parent when PowerLoom has it, else under the PR's
    // PBI, so it never comes in top-level. A bug among them is fixed through the review's fix task, so no `ado.newBug` carries it.
    public async Task InsertLinkedAsync(string vault, long runId, MappedWorkItem item, int pbiId, CancellationToken cancellation)
    {
        var parentId = await ParentInPowerLoomAsync(vault, item, cancellation) ?? pbiId;

        await InsertAsync(vault, runId, item, parentId, cancellation, forFixAll: true);
    }

    private async Task InsertAsync(string vault, long runId, MappedWorkItem item, int? parentId, CancellationToken cancellation, bool forFixAll = false)
    {
        var status = PipelineStatusRule.Initial(item.AdoState);
        var row = new WorkItem { AdoId = item.AdoId, Vault = vault, ParentId = parentId, Skills = "[]", ConfluencePages = "[]", PipelineStatus = status };

        Mirror(row, item);
        db.WorkItems.Add(row);
        PbiStatusChange.Set(db, row, null, status, Actor, runId);

        await db.SaveChangesAsync(cancellation);
        await LinkChildAsync(item, null, parentId, null, cancellation, forFixAll);
    }

    private async Task UpdateAsync(string vault, long runId, WorkItem existing, MappedWorkItem item, CancellationToken cancellation)
    {
        var parentId = await ParentInPowerLoomAsync(vault, item, cancellation);
        var previousParentId = existing.ParentId;
        var status = PipelineStatusRule.Next(existing.PipelineStatus, item.AdoState, existing.ClosedByUser);
        var closedInAdo = status == PipelineStatus.Closed && existing.PipelineStatus != PipelineStatus.Closed;
        var reassigned = await IsReassignedAsync(existing, item, status, cancellation);
        var reopened = BugReopening.IsReopened(existing.AdoState, item.AdoState);

        Mirror(existing, item);
        existing.ParentId = parentId;

        if (status != existing.PipelineStatus)
            PbiStatusChange.Set(db, existing, existing.PipelineStatus, status, Actor, runId);

        await db.SaveChangesAsync(cancellation);
        await LinkChildAsync(item, previousParentId, parentId, existing, cancellation);
        await CloseWhenOverAsync(existing, closedInAdo, reassigned, runId, cancellation);

        if (reopened)
            await Bugs.AppearAgainAsync(db, item.AdoId, cancellation);
    }

    // The settings are read only when the assignee changed, which few syncs see.
    private async Task<bool> IsReassignedAsync(WorkItem existing, MappedWorkItem item, PipelineStatus status, CancellationToken cancellation)
    {
        if (string.Equals(existing.AssignedTo, item.AssignedTo, StringComparison.OrdinalIgnoreCase))
            return false;

        var ado = await settings.ReadAdoAsync(existing.Vault, cancellation);

        return ado is not null && ReassignmentRule.ClosesPbi(status, existing.AssignedTo, item.AssignedTo, ado.User);
    }

    // Closed in ADO (Done/Removed) or gone to another team member: nothing on the PBI waits on anyone any more (user
    // decision 2026-10-21).
    private async Task CloseWhenOverAsync(WorkItem pbi, bool closedInAdo, bool reassigned, long runId, CancellationToken cancellation)
    {
        if (closedInAdo)
            await PbiOpenItems.CancelAsync(db, pbi.AdoId, Actor, runId, cancellation);

        if (reassigned)
            await PbiClosing.CloseReassignedAsync(db, pbi, Actor, runId, cancellation);
    }

    // An item synced before the team's own text fields and its attached files were read gets them once without an ADO
    // change; clearing the discussion rev has its notes rendered and its documents collected again (DiscussionSync).
    private async Task<bool> AddLateFieldsAsync(WorkItem existing, MappedWorkItem item, CancellationToken cancellation)
    {
        existing.ExtraFieldsMd = item.ExtraFieldsMd;
        existing.AttachedFiles = JsonSerializer.Serialize(item.AttachedFileUrls);
        existing.DiscussionRev = null;

        await db.SaveChangesAsync(cancellation);

        return true;
    }

    // A child whose parent came into PowerLoom after it (e.g. a deleted parent synced by hand again) is linked on the next
    // sync, not only on its next ADO change. True when it was linked.
    private async Task<bool> LinkArrivedParentAsync(string vault, WorkItem existing, MappedWorkItem item, CancellationToken cancellation)
    {
        if (existing.ParentId is not null || item.AdoParentId is null)
            return false;

        var parentId = await ParentInPowerLoomAsync(vault, item, cancellation);

        if (parentId is null)
            return false;

        existing.ParentId = parentId;

        await db.SaveChangesAsync(cancellation);
        await LinkChildAsync(item, null, parentId, existing, cancellation);

        return true;
    }

    // ADO's parent when PowerLoom has it in this vault, at any level; else the PBI of the pull request whose comment brought the item
    // in; else the item is top-level itself, e.g. a PBI under a Feature.
    private async Task<int?> ParentInPowerLoomAsync(string vault, MappedWorkItem item, CancellationToken cancellation)
    {
        return await AdoParentInPowerLoomAsync(vault, item, cancellation) ?? await CommentParentAsync(item.AdoId, cancellation);
    }

    private Task<int?> CommentParentAsync(int adoId, CancellationToken cancellation)
    {
        return db.PrCommentWorkItems.AsNoTracking()
            .Where(link => link.WorkItemId == adoId && link.GivesParent)
            .OrderBy(link => link.CreatedAt)
            .Select(link => (int?)link.PbiId)
            .FirstOrDefaultAsync(cancellation);
    }

    private async Task<int?> AdoParentInPowerLoomAsync(string vault, MappedWorkItem item, CancellationToken cancellation)
    {
        if (item.AdoParentId is null)
            return null;

        var parent = await db.WorkItems.AsNoTracking().Where(row => row.AdoId == item.AdoParentId && row.Vault == vault).Select(row => row.AdoId).SingleOrDefaultAsync(cancellation);

        return parent == 0 ? null : parent;
    }

    // A new child starts from its parent's skills and repos (user decision 2026-10-09); a [BUG] Task is recorded as a
    // bug of its parent (once). `existed` is the row PowerLoom already had, when there is one.
    private async Task LinkChildAsync(MappedWorkItem item, int? previousParentId, int? parentId, WorkItem? existed, CancellationToken cancellation, bool forFixAll = false)
    {
        if (parentId is null)
            return;

        if (parentId != previousParentId)
            await PbiChildren.InheritParentContextAsync(db, item.AdoId, parentId.Value, cancellation);

        if (BugRule.IsMarkedBug(item.Type, item.Title))
        {
            await Bugs.RecordAsync(db, item.AdoId, parentId.Value, BugSource.Ado, Actor, null, cancellation, alreadyHandedOver: await PredatesNestingAsync(existed, previousParentId, parentId.Value, cancellation), forFixAll: forFixAll);
        }
    }

    // An item that sat top-level while only top-level PBIs were parents: PowerLoom had it before nesting began, and it gets a parent
    // that is itself a child, the case the old rule refused. That is old work, so its bug is recorded as handed over and linking it
    // starts no paid run. Any other bug that gets its parent later (a deleted parent synced again, a bug created without one) is new.
    private async Task<bool> PredatesNestingAsync(WorkItem? existed, int? previousParentId, int parentId, CancellationToken cancellation)
    {
        if (existed is null || previousParentId is not null)
            return false;

        var startedAt = await GlobalSettings.ReadAsync<string>(db, WorkItemNesting.StartedAtKey, cancellation);

        if (startedAt is null || existed.CreatedAt >= DateTime.Parse(startedAt, null, System.Globalization.DateTimeStyles.RoundtripKind))
            return false;

        return await db.WorkItems.AsNoTracking().AnyAsync(row => row.AdoId == parentId && row.ParentId != null, cancellation);
    }

    private static void Mirror(WorkItem row, MappedWorkItem item)
    {
        row.Type = item.Type;
        row.Title = item.Title;
        row.AdoState = item.AdoState;
        row.IterationPath = item.IterationPath;
        row.AreaPath = item.AreaPath;
        row.AssignedTo = item.AssignedTo;
        row.Priority = item.Priority;
        row.BacklogPriority = item.BacklogPriority;
        row.Effort = item.Effort;
        row.RemainingWork = item.RemainingWork;
        row.Tags = item.Tags.Count > 0 ? string.Join("; ", item.Tags) : null;
        row.Rev = item.Rev;
        row.ContentHash = item.ContentHash;
        row.DescriptionMd = item.DescriptionMd;
        row.AcceptanceCriteriaMd = item.AcceptanceCriteriaMd;
        row.ExtraFieldsMd = item.ExtraFieldsMd;
        row.AttachedFiles = JsonSerializer.Serialize(item.AttachedFileUrls);
        row.AdoChangedAt = item.AdoChangedAt;
        row.SyncedAt = DateTime.UtcNow;
    }
}
