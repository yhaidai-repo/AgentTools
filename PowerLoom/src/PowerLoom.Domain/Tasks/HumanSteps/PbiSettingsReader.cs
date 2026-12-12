using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks.HumanSteps.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Domain.Tasks.HumanSteps;

// What the given PBIs have saved: the repos agents work in (the vault's documented ones and the confirmed ones, an unconfirmed guess or a repo
// disabled in Settings left out, as the PBI page lists them), the skills and the work branch with its base.
public static class PbiSettingsReader
{
    public static async Task<Dictionary<int, PbiSettings>> LoadAsync(PowerLoomDbContext db, int[] adoIds, CancellationToken cancellation)
    {
        var items = await db.WorkItems.AsNoTracking().Where(row => adoIds.Contains(row.AdoId)).Select(row => new { row.AdoId, row.Skills, row.WorkBranch, row.WorkBaseBranch }).ToListAsync(cancellation);
        var repos = await db.PbiRepos.AsNoTracking()
            .Where(row => adoIds.Contains(row.PbiId) && !row.Repo.Excluded && (row.Source == RepoSource.VaultDocumented || row.Source == RepoSource.UserConfirmed))
            .Select(row => new { row.PbiId, row.Repo.Name })
            .ToListAsync(cancellation);
        var namesByPbi = repos.ToLookup(row => row.PbiId, row => row.Name);

        return items.ToDictionary(item => item.AdoId, item => new PbiSettings(namesByPbi[item.AdoId].ToHashSet(StringComparer.OrdinalIgnoreCase), PbiSkills.NamesOf(item.Skills).ToHashSet(), item.WorkBranch, item.WorkBaseBranch));
    }
}
