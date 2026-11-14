using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.Flows;

// The system flow PowerLoom ships so a new draft reaches the Tech-writer (plan AI, user decision 2026-11-14), as it ships the vault review
// schedule: one Tech-writer node on a docs task, started by `vault.newDraft`, approval Auto. It is made once per vault, when the vault is
// added and by the draft scan of a vault that has none yet (so the vaults that exist get it, and a refused save is tried again at the next
// scan); `vault:<name>:docsFromDraftsFlowSeeded` records that the vault was handled, so after that it is an ordinary flow and one the user
// edits or deletes stays as they left it. A vault that has a New draft flow already, or a flow with this name, gets none. The save goes
// through FlowCatalogue; when it refuses (the Tech-writer is not configured yet, as before the agent runner's first start) nothing is
// marked, and the warning is logged once per vault until the flow exists.
public sealed class DocsFromDraftsFlow(PowerLoomDbContext db, FlowCatalogue catalogue, ILogger<DocsFromDraftsFlow> logger)
{
    public const string SeededSetting = "docsFromDraftsFlowSeeded";
    public const string Name = "Docs from drafts";

    private const string Agent = "tech-writer";
    private const string Kind = "docs";
    private const string UniqueViolation = "23505";
    private const string NameConstraint = "flow_vault_name_key";

    private static readonly ConcurrentDictionary<string, byte> WarnedVaults = new();

    public async Task EnsureAsync(string vault, CancellationToken cancellation)
    {
        if (await VaultSettings.ReadRawAsync(db, vault, SeededSetting, cancellation) is not null)
            return;

        if (!await HasOrSavesFlowAsync(vault, cancellation))
            return;

        await VaultSettings.SaveIfAbsentAsync(db, vault, SeededSetting, true, cancellation);
    }

    // For the draft scan, which must go on whatever happens here: a failure is logged, never thrown.
    public async Task TryEnsureAsync(string vault, CancellationToken cancellation)
    {
        try
        {
            await EnsureAsync(vault, cancellation);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            db.ChangeTracker.Clear();
            logger.LogError(error, "vault {Vault}: the system flow \"{Flow}\" could not be made", vault, Name);
        }
    }

    private async Task<bool> HasOrSavesFlowAsync(string vault, CancellationToken cancellation)
    {
        return await HasOwnFlowAsync(vault, cancellation) || await SaveAsync(vault, cancellation);
    }

    private Task<bool> HasOwnFlowAsync(string vault, CancellationToken cancellation)
    {
        return db.Flows.AnyAsync(flow => flow.Vault == vault && (flow.Trigger == FlowTriggers.NewDraft || flow.Name == Name), cancellation);
    }

    // True when the flow is there: saved now, or by a save that ran at the same time.
    private async Task<bool> SaveAsync(string vault, CancellationToken cancellation)
    {
        var node = new FlowNodeInput("start", FlowNodeTypes.Agent, Agent, Kind, "Merge the draft", 1, new FlowPosition(0, 0));

        try
        {
            var saved = await catalogue.SaveAsync(new FlowInput(null, vault, Name, new FlowDefinitionInput([node], []), FlowTriggers.NewDraft, RunConfigs.Auto), cancellation);

            return saved.Ok ? Made(vault) : Refused(vault, saved.Problem!.Detail);
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException { SqlState: UniqueViolation, ConstraintName: NameConstraint })
        {
            db.ChangeTracker.Clear();

            return true;
        }
    }

    private static bool Made(string vault)
    {
        WarnedVaults.TryRemove(vault, out _);

        return true;
    }

    private bool Refused(string vault, string problem)
    {
        if (WarnedVaults.TryAdd(vault, 0))
            logger.LogWarning("vault {Vault}: the system flow \"{Flow}\" was not made, the draft scan tries again: {Problem}", vault, Name, problem);

        return false;
    }
}
