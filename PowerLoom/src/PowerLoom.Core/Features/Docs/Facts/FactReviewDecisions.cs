using PowerLoom.Contracts;
using PowerLoom.Features.Docs.Facts.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Docs.Facts;

// What the vault review decides about a due fact without changing the register. A fact it could not check is a `keep` decision with the
// fact's id, like a kept known issue: the review's list leaves it out for the review period unless the fact's own Updated date moves.
public sealed class FactReviewDecisions(FactRegister facts, PowerLoomDbContext db, TimeProvider clock)
{
    private const int ReasonsMax = 300;

    public async Task<Outcome<UncheckedFact>> UncheckedAsync(string vault, UncheckFactRequest request, CancellationToken cancellation)
    {
        var problem = ReasonsProblem(request.Reasons) ?? await FactRuns.ProblemAsync(db, vault, request.RunId, cancellation);

        if (problem is not null)
            return Outcome<UncheckedFact>.Failure(Problem.Invalid(problem));

        var found = await facts.FindAsync(vault, request.Path, request.Id, cancellation);

        if (!found.Ok)
            return Outcome<UncheckedFact>.Failure(found.Problem);

        await RecordAsync(vault, request, cancellation);

        return Outcome<UncheckedFact>.Success(new UncheckedFact(request.Path, request.Id));
    }

    private static string? ReasonsProblem(string reasons) =>
        !string.IsNullOrWhiteSpace(reasons) && FactShape.IsOneLine(reasons, ReasonsMax) ? null : $"reasons is one line (at most {ReasonsMax} characters) saying what stopped the check.";

    private async Task RecordAsync(string vault, UncheckFactRequest request, CancellationToken cancellation)
    {
        var now = clock.GetUtcNow().UtcDateTime;

        db.VaultReviewDecisions.Add(new VaultReviewDecision { Vault = vault, Path = request.Path, RecordId = request.Id, Action = VaultReviewAction.Keep, Reasons = request.Reasons, NoteMtime = now, RunId = request.RunId, DecidedAt = now });

        await db.SaveChangesAsync(cancellation);
    }
}
