using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using PowerLoom.DevHubIntegration.Features.BrowserArtefacts.Models;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Items;

namespace PowerLoom.DevHubIntegration.Features.BrowserArtefacts;

// A run's browser recordings (video, trace, screenshots) past the buffer; a run whose test report has a failed case or
// that reported a bug keeps them longer. The browser service lists the owners and deletes; unset or silent, nothing
// happens until the next day. The test report (verdicts, cases, file names) stays in the database.
public sealed class BrowserArtefactsCleaner(PowerLoomDbContext db, IBrowserArtefacts artefacts, IOptions<BrowserServiceOptions> options) : IArtefactCleaner, IStorageArea
{
    public const string StoreName = "browser-artefacts";
    private const string RunOwnerPrefix = "powerloom-run-";
    private const string ChatOwnerPrefix = "powerloom-chat-";
    private const string NotConfigured = "the browser service isn't set (BROWSER_URL, BROWSER_TOKEN)";
    private const string NoAnswer = "the browser service didn't answer";

    public string Store => StoreName;

    // The stack's own prefix (POWERLOOM_OWNER_PREFIX) in front of the owner names its runs and chats get; empty on the live stack.
    private string RunPrefix => options.Value.OwnerPrefix + RunOwnerPrefix;

    private string ChatPrefix => options.Value.OwnerPrefix + ChatOwnerPrefix;

    public async Task<CleanerResult> CleanAsync(CleanupContext context, CancellationToken cancellation)
    {
        if (context.CutoffOf(context.Settings.BrowserArtefactDays) is null)
            return CleanerResult.Off;

        if (!artefacts.IsConfigured)
            return CleanerResult.Skipped(NotConfigured);

        var owners = await artefacts.ListOwnersAsync(cancellation);

        if (owners is null)
            return CleanerResult.Skipped($"{NoAnswer}; tried again tomorrow");

        return new CleanerResult(await CleanOwnersAsync(context, owners, cancellation));
    }

    // Only the recordings of the vault's runs and chats; an owner PowerLoom doesn't know belongs to no vault.
    public async Task<AreaSize> MeasureAsync(string vault, CancellationToken cancellation)
    {
        if (!artefacts.IsConfigured)
            return AreaSize.Unknown(NotConfigured);

        var owners = await artefacts.ListOwnersAsync(cancellation);

        if (owners is null)
            return AreaSize.Unknown(NoAnswer);

        return new AreaSize(await BytesOfVaultAsync(vault, owners, cancellation));
    }

    private async Task<long> BytesOfVaultAsync(string vault, IReadOnlyList<OwnerArtefacts> owners, CancellationToken cancellation)
    {
        var runs = await RunIdsOfVaultAsync(vault, owners, cancellation);
        var chats = await ChatOwnersOfVaultAsync(vault, owners, cancellation);

        return owners.Where(owner => chats.Contains(owner.Owner) || (RunIdOf(owner.Owner) is { } runId && runs.Contains(runId))).Sum(owner => owner.Bytes);
    }

    private async Task<HashSet<long>> RunIdsOfVaultAsync(string vault, IReadOnlyList<OwnerArtefacts> owners, CancellationToken cancellation)
    {
        var listed = owners.Select(owner => RunIdOf(owner.Owner)).OfType<long>().ToList();

        return await db.AgentRuns.AsNoTracking()
            .Where(run => listed.Contains(run.Id) && (run.Pbi != null ? run.Pbi.Vault : run.Item != null ? run.Item.Vault : "") == vault)
            .Select(run => run.Id)
            .ToHashSetAsync(cancellation);
    }

    private async Task<HashSet<string>> ChatOwnersOfVaultAsync(string vault, IReadOnlyList<OwnerArtefacts> owners, CancellationToken cancellation)
    {
        var listed = owners.Select(owner => owner.Owner).Where(IsChatOwner).ToArray();

        return await db.Database.SqlQuery<string>($"select owner as \"Value\" from chat_browser_owner where vault = {vault} and owner = any({listed})").ToHashSetAsync(cancellation);
    }

    private async Task<List<CleanupAction>> CleanOwnersAsync(CleanupContext context, IReadOnlyList<OwnerArtefacts> owners, CancellationToken cancellation)
    {
        var actions = new List<CleanupAction>();

        foreach (var owner in owners)
        {
            var due = RunIdOf(owner.Owner) is { } runId
                ? await IsDueAsync(context, owner, runId, cancellation)
                : IsChatOwner(owner.Owner) && await ChatIsDueAsync(context, owner, cancellation);

            if (due)
                actions.Add(await DeleteAsync(context, owner, cancellation));
        }

        return actions;
    }

    private async Task<bool> ChatIsDueAsync(CleanupContext context, OwnerArtefacts owner, CancellationToken cancellation)
    {
        var chat = await db.Database.SqlQuery<RecordedChat>($"select vault as \"Vault\", expires_at as \"ExpiresAt\", closed_at as \"ClosedAt\" from chat_browser_owner where owner={owner.Owner}").SingleOrDefaultAsync(cancellation);
        if (chat is null || chat.Vault != context.Vault) return false;
        var cutoff = context.CutoffOf(context.Settings.BrowserArtefactDays);
        // Both the persisted inactivity and recording age must be past the buffer. Unknown legacy owners stay intact.
        return cutoff is not null && (chat.ClosedAt ?? chat.ExpiresAt) < cutoff.Value.UtcDateTime && owner.ModifiedAt < cutoff;
    }

    private sealed record RecordedChat(string Vault, DateTime ExpiresAt, DateTime? ClosedAt);

    // Due when the run (of this vault) ended before its buffer; a run PowerLoom doesn't know goes by the folder's date.
    private async Task<bool> IsDueAsync(CleanupContext context, OwnerArtefacts owner, long runId, CancellationToken cancellation)
    {
        var run = await RunOfAsync(runId, cancellation);

        if (run is null)
            return owner.ModifiedAt < context.CutoffOf(context.Settings.BrowserArtefactDays);

        if (run.Vault != context.Vault || run.EndedAt is null)
            return false;

        var days = await KeepsLongerAsync(run, cancellation) ? context.Settings.FailedRunBrowserArtefactDays : context.Settings.BrowserArtefactDays;

        return context.CutoffOf(days) is { } cutoff && run.EndedAt < cutoff.UtcDateTime;
    }

    private async Task<RecordedRun?> RunOfAsync(long runId, CancellationToken cancellation)
    {
        return await db.AgentRuns.AsNoTracking()
            .Where(run => run.Id == runId)
            .Select(run => new RecordedRun(run.Id, run.PbiId, run.StartedAt, run.EndedAt, run.Pbi != null ? run.Pbi.Vault : run.Item != null ? run.Item.Vault : ""))
            .SingleOrDefaultAsync(cancellation);
    }

    // A failed case in the run's test report, or a bug reported on the PBI while the run was at work.
    private async Task<bool> KeepsLongerAsync(RecordedRun run, CancellationToken cancellation)
    {
        var reports = await db.LocalItems.AsNoTracking().Where(item => item.CreatedByRun == run.Id && item.Kind == ItemKinds.TestReport).Select(item => item.Data).ToListAsync(cancellation);

        if (reports.Any(Domain.Pbis.TestReportData.HasFailedCase))
            return true;

        return run.PbiId is not null && await db.Bugs.AnyAsync(bug => bug.PbiId == run.PbiId && bug.CreatedAt >= run.StartedAt && bug.CreatedAt <= run.EndedAt, cancellation);
    }

    private async Task<CleanupAction> DeleteAsync(CleanupContext context, OwnerArtefacts owner, CancellationToken cancellation)
    {
        var deleted = await artefacts.DeleteOwnerAsync(owner.Owner, context.DryRun, cancellation);

        if (deleted is null)
            return CleanupAction.Failed(StoreName, owner.Owner, owner.Bytes, NoAnswer);

        return context.DryRun ? CleanupAction.Planned(StoreName, owner.Owner, deleted.Bytes) : CleanupAction.Removed(StoreName, owner.Owner, deleted.Bytes);
    }

    private bool IsChatOwner(string owner) => owner.StartsWith(ChatPrefix, StringComparison.Ordinal);

    private long? RunIdOf(string owner)
    {
        if (!owner.StartsWith(RunPrefix, StringComparison.Ordinal))
            return null;

        var id = owner[RunPrefix.Length..];

        return id.Length > 0 && id.All(char.IsAsciiDigit) && long.TryParse(id, out var runId) ? runId : null;
    }
}
