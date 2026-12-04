using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Docs.TestCases;
using PowerLoom.Features.Repos.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Repos;

// A catalogue repo's test-case folder key (user decision 2026-12-03): its cases go in `test-cases/<key>/`, or under its name while it has
// none, so a renamed repo keeps its cases. Two repos of a vault never share a folder, whether it comes from a key or a name. The notes already
// written stay where they are when the key changes.
public static class TestCasesFolders
{
    public static async Task<Outcome<RepoTestCasesFolder>> SetAsync(PowerLoomDbContext db, string vault, string id, string? folder, CancellationToken cancellation)
    {
        var key = string.IsNullOrWhiteSpace(folder) ? null : folder.Trim();
        var problem = key is null ? null : TestCaseChecks.FolderKeyProblem(key);

        if (problem is not null)
        {
            return Outcome<RepoTestCasesFolder>.Failure(Problem.Invalid(problem));
        }

        var name = await db.Repos.AsNoTracking().Where(row => row.Vault == vault && row.Id == id).Select(row => row.Name).FirstOrDefaultAsync(cancellation);

        if (name is null)
        {
            return Outcome<RepoTestCasesFolder>.Failure(Problem.NotFound($"{id} isn't a repository of vault {vault}."));
        }

        var holder = await HolderAsync(db, vault, id, key ?? name, cancellation);

        if (holder is not null)
        {
            return Outcome<RepoTestCasesFolder>.Failure(Problem.Conflict($"test-cases/{key ?? name} is already the test-case folder of {holder}: each repository of a vault has its own."));
        }

        await db.Repos.Where(row => row.Vault == vault && row.Id == id).ExecuteUpdateAsync(set => set.SetProperty(row => row.TestCasesFolder, key), cancellation);

        return Outcome<RepoTestCasesFolder>.Success(new RepoTestCasesFolder(id, name, key));
    }

    // Folders are compared without case, as a Windows vault folder is.
    private static Task<string?> HolderAsync(PowerLoomDbContext db, string vault, string id, string folder, CancellationToken cancellation)
    {
        var lowered = folder.ToLowerInvariant();

        return db.Repos.AsNoTracking()
            .Where(row => row.Vault == vault && row.Id != id && (row.TestCasesFolder ?? row.Name).ToLower() == lowered)
            .Select(row => row.Name)
            .FirstOrDefaultAsync(cancellation);
    }
}
