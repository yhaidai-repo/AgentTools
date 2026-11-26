using Microsoft.EntityFrameworkCore;
using PowerLoom.AdoIntegration.Client;
using PowerLoom.AdoIntegration.Settings;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.AdoIntegration.Features.RemoteBranches;

// Asks Azure DevOps' refs API for the base in each ADO repo of the PBI and of the top of its parents. A person waits on it (a save, an
// answer taken at a run's start), so the whole check has a deadline; past it, or when ADO refuses, nothing is decided here.
public sealed class AdoRemoteBranches(PowerLoomDbContext db, AdoSettingsStore settings, IAdoClientFactory clients) : IRemoteBranches
{
    private static readonly TimeSpan Deadline = TimeSpan.FromSeconds(8);

    public async Task<string?> MissingAsync(int adoId, string branch, CancellationToken cancellation)
    {
        var repos = await AdoReposAsync(adoId, cancellation);

        if (repos.Count == 0)
        {
            return null;
        }

        var ado = await settings.ReadAdoAsync(repos[0].Vault, cancellation);

        if (ado is null || !ado.IsConfigured)
        {
            return null;
        }

        var missing = await MissingInAsync(ado, repos, branch, cancellation);

        return missing.Count == 0 ? null : $"{branch} isn't a branch of {string.Join(", ", missing)} in Azure DevOps.";
    }

    private async Task<List<string>> MissingInAsync(AdoSettings ado, List<Repo> repos, string branch, CancellationToken cancellation)
    {
        using var budget = CancellationTokenSource.CreateLinkedTokenSource(cancellation);

        budget.CancelAfter(Deadline);

        try
        {
            var heads = await Task.WhenAll(repos.Select(repo => clients.For(AdoRepoConnection.For(ado, repo.AdoProject)).GetBranchHeadAsync(repo.Id, branch, budget.Token)));

            return repos.Where((_, index) => heads[index] is null).Select(repo => repo.Name).ToList();
        }
        catch (AdoRequestException)
        {
            return [];
        }
        catch (OperationCanceledException) when (!cancellation.IsCancellationRequested)
        {
            return [];
        }
    }

    private async Task<List<Repo>> AdoReposAsync(int adoId, CancellationToken cancellation)
    {
        var owner = await WorkBranches.OwnerAsync(db, adoId, cancellation);
        int[] ids = owner is null ? [adoId] : [adoId, owner.AdoId];

        return await db.PbiRepos.AsNoTracking().Where(row => ids.Contains(row.PbiId) && row.Repo.Kind == RepoKind.Ado && !row.Repo.Excluded)
            .Select(row => row.Repo).Distinct().OrderBy(repo => repo.Name).ToListAsync(cancellation);
    }
}
