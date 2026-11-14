using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Docs.Facts.Models;
using PowerLoom.Features.Docs.Records;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Docs.Facts;

// An agent or a chat only proposes a fact (user decision 2026-11-13): this asks the user, with a question that has Accept and
// Reject buttons. The fact is written when the user accepts (FactProposalAnswers), nothing when they reject or dismiss.
public sealed partial class FactProposals(PowerLoomDbContext db, VaultRoots roots)
{
    private const string Prefix = "Q";

    public static string RegisterPathOf(string project) => $"{project}/{project}-facts.md";

    public async Task<Outcome<ProposedFact>> ProposeAsync(string vault, ProposeFactRequest request, CancellationToken cancellation)
    {
        var problem = ShapeProblem(request) ?? ProjectProblem(vault, request) ?? await ContextProblemAsync(vault, request, cancellation) ?? await RunProblemAsync(vault, request.RunId, cancellation);

        if (problem is not null)
            return Outcome<ProposedFact>.Failure(Problem.Invalid(problem));

        return Outcome<ProposedFact>.Success(await ProposeOnceAsync(vault, request, cancellation));
    }

    private static string? ShapeProblem(ProposeFactRequest request) =>
        ProjectKey().IsMatch(request.Project) ? FactShape.ProblemOf(request.Claim, request.CheckedIn, request.RecheckDays) : "project is the vault folder name of the project, e.g. shop.";

    private string? ProjectProblem(string vault, ProposeFactRequest request)
    {
        return Directory.Exists(Path.Combine(roots.RootOf(vault), request.Project)) ? null : $"{vault} has no project folder {request.Project}.";
    }

    private Task<string?> ContextProblemAsync(string vault, ProposeFactRequest request, CancellationToken cancellation) => RecordContextValidation.ProblemAsync(request.Context, vault, db, cancellation);

    // The run that proposes exists and works in this vault; an unknown run would fail the question's link to it.
    private async Task<string?> RunProblemAsync(string vault, long? runId, CancellationToken cancellation)
    {
        if (runId is null)
            return null;

        var run = await db.AgentRuns.AsNoTracking().Where(row => row.Id == runId).Select(row => new { row.ItemId }).SingleOrDefaultAsync(cancellation);

        if (run is null)
            return "runId is not an agent run.";

        var itemVault = run.ItemId is null ? vault : await db.LocalItems.AsNoTracking().Where(item => item.Id == run.ItemId).Select(item => item.Vault).SingleOrDefaultAsync(cancellation);

        return itemVault == vault ? null : "The run is not in this vault.";
    }

    // The check for a proposal still waiting and the new question are one step per claim: two calls at once (a double call, a
    // chat and an agent) take turns on the claim's lock, so the second finds the first's question.
    private async Task<ProposedFact> ProposeOnceAsync(string vault, ProposeFactRequest request, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        await LockClaimAsync(vault, request, cancellation);

        var waiting = await WaitingProposalAsync(vault, request, cancellation);
        var proposed = waiting is null ? new ProposedFact(await CreateQuestionAsync(vault, request, cancellation), false) : new ProposedFact(waiting, true);

        await transaction.CommitAsync(cancellation);

        return proposed;
    }

    private Task LockClaimAsync(string vault, ProposeFactRequest request, CancellationToken cancellation)
    {
        var key = $"fact-proposal:{vault}:{request.Project}:{request.Claim}";

        return db.Database.ExecuteSqlInterpolatedAsync($"select pg_advisory_xact_lock(hashtextextended({key}, 0))", cancellation);
    }

    // A proposal still waiting for the user is the same question: a replayed call, or a second chat noticing the same thing, adds nothing.
    private async Task<string?> WaitingProposalAsync(string vault, ProposeFactRequest request, CancellationToken cancellation)
    {
        var title = FactProposalItem.TitleOf(request);
        var candidates = await db.LocalItems.AsNoTracking()
            .Where(item => item.Vault == vault && item.Kind == ItemKinds.Question && item.Status == ItemStatus.Open && item.Title == title)
            .Select(item => new { item.Id, item.Data })
            .ToListAsync(cancellation);

        return candidates.FirstOrDefault(item => IsSameProposal(FactProposalItem.ProposalOf(item.Data), request))?.Id;
    }

    private static bool IsSameProposal(FactProposalData? waiting, ProposeFactRequest request) => waiting?.Project == request.Project && waiting.Claim == request.Claim;

    private async Task<string> CreateQuestionAsync(string vault, ProposeFactRequest request, CancellationToken cancellation)
    {
        var pbiId = request.Context?.PbiId;
        var id = pbiId is { } pbi ? await ItemIds.NextAsync(db, Prefix, pbi, cancellation) : await ItemIds.NextGlobalAsync(db, Prefix, cancellation);

        db.LocalItems.Add(new LocalItem
        {
            Id = id,
            Kind = ItemKinds.Question,
            PbiId = pbiId,
            Vault = vault,
            Title = FactProposalItem.TitleOf(request),
            Status = ItemStatus.Open,
            Assignee = HumanTasks.Assignee,
            Body = FactProposalItem.BodyOf(request, RegisterPathOf(request.Project)),
            Data = FactProposalItem.DataOf(request),
            CreatedByRun = request.RunId,
            HeldBy = "[]",
        });

        await db.SaveChangesAsync(cancellation);

        return id;
    }

    [GeneratedRegex(@"^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$")]
    private static partial Regex ProjectKey();
}
