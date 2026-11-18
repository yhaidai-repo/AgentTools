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

    public static async Task<Outcome<UpdatedPbi>> ApplyAsync(PowerLoomDbContext db, int adoId, PbiPatch patch, CancellationToken cancellation)
    {
        if (patch == new PbiPatch())
            return Outcome<UpdatedPbi>.Failure(Problem.Invalid($"Nothing to change: send at least one of {BranchTypeField}."));

        var current = await db.WorkItems.AsNoTracking().Where(row => row.AdoId == adoId).Select(row => new PbiPatch(row.BranchType)).SingleOrDefaultAsync(cancellation);
        var owner = await WorkBranches.OwnerAsync(db, adoId, cancellation);

        if (current is null || owner is null)
            return Outcome<UpdatedPbi>.Failure(Problem.NotFound($"PBI-{adoId} isn't in PowerLoom."));

        var problems = Problems(patch, adoId, owner);

        if (problems.Count > 0)
            return Outcome<UpdatedPbi>.Failure(Problem.Invalid(string.Join(" ", problems)));

        var updated = current with { BranchType = patch.BranchType ?? current.BranchType };

        await db.Database.ExecuteSqlAsync($"update work_item set branch_type = {updated.BranchType} where ado_id = {adoId}", cancellation);

        return Outcome<UpdatedPbi>.Success(new UpdatedPbi(adoId, Changed(current, updated), updated.BranchType));
    }

    private static List<string> Problems(PbiPatch patch, int adoId, BranchOwner owner)
    {
        string?[] problems = [patch.BranchType is null ? null : WorkBranchNames.TypeProblem(patch.BranchType) ?? WorkBranches.ChildProblem(adoId, owner, BranchTypeField)];

        return problems.OfType<string>().ToList();
    }

    private static List<string> Changed(PbiPatch current, PbiPatch updated)
    {
        (string Field, bool Changed)[] fields = [(BranchTypeField, updated.BranchType != current.BranchType)];

        return fields.Where(field => field.Changed).Select(field => field.Field).ToList();
    }
}
