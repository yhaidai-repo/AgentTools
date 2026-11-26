using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Domain.Pbis;

// A patch of a PBI's own fields (pbi.update): every field sent is checked first, and nothing changes when one is invalid; then only the
// fields sent are written. A new field adds its check to Problems and its column to the write.
public static class PbiUpdates
{
    private const string BranchTypeField = "branchType";
    private const string BaseField = "base";

    public static async Task<Outcome<UpdatedPbi>> ApplyAsync(PowerLoomDbContext db, int adoId, PbiPatch patch, CancellationToken cancellation)
    {
        if (patch == new PbiPatch())
            return Outcome<UpdatedPbi>.Failure(Problem.Invalid($"Nothing to change: send at least one of {BranchTypeField}, {BaseField}."));

        var current = await db.WorkItems.AsNoTracking().Where(row => row.AdoId == adoId).Select(row => new PbiPatch(row.BranchType, row.WorkBaseBranch)).SingleOrDefaultAsync(cancellation);
        var owner = await WorkBranches.OwnerAsync(db, adoId, cancellation);

        if (current is null || owner is null)
            return Outcome<UpdatedPbi>.Failure(Problem.NotFound($"PBI-{adoId} isn't in PowerLoom."));

        var problems = Problems(patch, adoId, owner);

        if (problems.Count > 0)
            return Outcome<UpdatedPbi>.Failure(Problem.Invalid(string.Join(" ", problems)));

        var updated = current with { BranchType = patch.BranchType ?? current.BranchType, Base = BaseAfter(patch.Base, current.Base) };

        await db.Database.ExecuteSqlAsync($"update work_item set branch_type = {updated.BranchType} where ado_id = {adoId}", cancellation);
        await SaveBaseAsync(db, adoId, patch.Base, cancellation);

        return Outcome<UpdatedPbi>.Success(new UpdatedPbi(adoId, Changed(current, updated), updated.BranchType, updated.Base));
    }

    private static List<string> Problems(PbiPatch patch, int adoId, BranchOwner owner)
    {
        string?[] problems =
        [
            patch.BranchType is null ? null : WorkBranchNames.TypeProblem(patch.BranchType) ?? WorkBranches.ChildProblem(adoId, owner, BranchTypeField),
            patch.Base is null ? null : WorkBases.NameProblem(patch.Base) ?? WorkBranches.ChildProblem(adoId, owner, BaseField),
        ];

        return problems.OfType<string>().ToList();
    }

    // The base a patch leaves: unchanged when not sent, none when sent empty, else the branch name as WorkBases stores it.
    private static string? BaseAfter(string? sent, string? current)
    {
        if (sent is null)
        {
            return current;
        }

        return sent.Trim().Length == 0 ? null : WorkBases.NameOf(sent);
    }

    private static async Task SaveBaseAsync(PowerLoomDbContext db, int adoId, string? sent, CancellationToken cancellation)
    {
        if (sent is not null)
        {
            await WorkBases.SaveAsync(db, adoId, sent, cancellation);
        }
    }

    private static List<string> Changed(PbiPatch current, PbiPatch updated)
    {
        (string Field, bool Changed)[] fields = [(BranchTypeField, updated.BranchType != current.BranchType), (BaseField, updated.Base != current.Base)];

        return fields.Where(field => field.Changed).Select(field => field.Field).ToList();
    }
}
