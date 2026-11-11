using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Pbis.Models;
using PowerLoom.Features.Pbis.BugBatches;
using PowerLoom.Features.Tasks.ReportBug.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;
using Wolverine;
using Wolverine.Http;

namespace PowerLoom.Features.Tasks.ReportBug;

// The one place a bug is reported (user decision 2026-11-11): Management agents, flow agents, MCP chats and the autotest agent all call
// it. A report is a new PowerLoom work item of type Bug under the PBI it was found on, linked to the reporting task, its run, the flow
// execution and the pull request when they are known (BugFoundBy). No Management task is made. Found outside a flow, the bug is published
// as an `ado.newBug` event, in a group with the parent's other bugs not handed over yet; found by a task of a flow execution, it is that
// execution's and publishes nothing. A link to a child item files it under that child's parent.
public static class ReportBugEndpoint
{
    private const int TitleMax = 240;
    private const int DefaultPriority = 2;

    [WolverinePost("/api/bugs")]
    public static async Task<Results<Ok<ReportedBug>, ProblemHttpResult>> Post(ReportBugRequest request, PowerLoomDbContext db, BugBatchStarter batches, IMessageBus bus, CancellationToken cancellation)
    {
        var parent = await ParentOfAsync(db, request, cancellation);

        if (!parent.Ok)
            return parent.Problem.ToProblemResult();

        var actor = string.IsNullOrWhiteSpace(request.Actor) ? "human" : request.Actor.Trim();
        var found = await BugFoundBy.ReadAsync(db, request.ReportingTaskId, request.ReportingRunId, parent.Value.Vault, cancellation);
        var created = await CreateOnceAsync(db, request, parent.Value, actor, found, cancellation);

        if (!created.Ok)
            return created.Problem.ToProblemResult();

        // Retry publication too: a response or bus failure after persistence still returns the same bug on retry.
        await HandOutAsync(batches, bus, parent.Value, created.Value, actor, found.ExecutionId, cancellation);
        await bus.PublishAsync(new PbiChanged(parent.Value.Vault, parent.Value.AdoId));

        return TypedResults.Ok(new ReportedBug(created.Value, parent.Value.AdoId));
    }

    private static async Task<Outcome<ParentPbi>> ParentOfAsync(PowerLoomDbContext db, ReportBugRequest request, CancellationToken cancellation)
    {
        var problem = ProblemOf(request);

        if (problem is not null)
            return Outcome<ParentPbi>.Failure(problem);

        var parentId = PbiReference.Parse(request.Parent);

        if (parentId is null)
            return Outcome<ParentPbi>.Failure(Problem.Invalid($"Not a PBI link or id: {request.Parent}"));

        var parent = await PbiChildren.TopLevelAsync(db, parentId.Value, cancellation);

        return parent is null ? Outcome<ParentPbi>.Failure(Problem.NotFound($"PBI-{parentId} isn't in PowerLoom.")) : Outcome<ParentPbi>.Success(parent);
    }

    // The bug item and its record in one transaction. The same report within a day, from a retried call or a second reporter, returns the
    // bug already made (BugIdentity); a changed field is a new report.
    private static async Task<Outcome<int>> CreateOnceAsync(PowerLoomDbContext db, ReportBugRequest request, ParentPbi parent, string actor, FoundBy found, CancellationToken cancellation)
    {
        var bug = new NewPbi(parent.Vault, request.Title.Trim(), BugRule.ReportedType, request.Priority ?? DefaultPriority, Text(request.DescriptionMd), null, parent.AdoId);
        var identity = BugIdentity.Of(request.ClientRequestId, bug);

        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        var made = await MadeBeforeAsync(db, identity, cancellation);
        var adoId = made ?? await CreateAsync(db, identity, bug, parent, actor, found, cancellation);

        await transaction.CommitAsync(cancellation);

        return Outcome<int>.Success(adoId);
    }

    private static async Task<int> CreateAsync(PowerLoomDbContext db, string identity, NewPbi bug, ParentPbi parent, string actor, FoundBy found, CancellationToken cancellation)
    {
        var adoId = await LocalPbis.CreateAsync(db, actor, bug, cancellation);

        await Bugs.RecordAsync(db, adoId, parent.AdoId, BugSource.Internal, actor, found.Origin, cancellation);

        // Found by a task of a flow execution, the bug is that execution's from the moment it exists (the same transaction), whatever
        // the request's retry does later.
        if (found.ExecutionId is not null)
            await Bugs.MarkExecutionAsync(db, adoId, found.ExecutionId, cancellation);

        await db.Database.ExecuteSqlAsync($"""
            insert into bug_report_receipt (request_id, request_hash, ado_id, created_at) values ({identity}, {identity}, {adoId}, now())
            on conflict (request_id) do update set ado_id = excluded.ado_id, created_at = now()
            """, cancellation);

        return adoId;
    }

    // The bug a report of this identity made in the last day, if any; reports of one identity wait for each other.
    private static async Task<int?> MadeBeforeAsync(PowerLoomDbContext db, string identity, CancellationToken cancellation)
    {
        await db.Database.ExecuteSqlAsync($"select pg_advisory_xact_lock(hashtextextended({identity}, 0))", cancellation);

        var made = await db.Database.SqlQuery<int>($"select ado_id as \"Value\" from bug_report_receipt where request_id = {identity} and created_at > now() - make_interval(hours => {BugIdentity.WindowHours})").ToListAsync(cancellation);

        return made.Count == 0 ? null : made[0];
    }

    // Bugs follow the same rules as the sync's (user decisions 2026-11-09, 2026-11-11): found by a flow execution's task, the bug is that
    // execution's (its note is written, nothing else); otherwise it is published at once, in a group with the parent's other bugs
    // not handed over yet.
    private static async Task HandOutAsync(BugBatchStarter batches, IMessageBus bus, ParentPbi parent, int adoId, string actor, string? executionId, CancellationToken cancellation)
    {
        if (executionId is null)
            await batches.StartAsync(parent.AdoId, cancellation);
        else
            await bus.PublishAsync(new PreparePbi(parent.Vault, adoId, actor, Mode: PrepareMode.NoteOnly));
    }

    private static Problem? ProblemOf(ReportBugRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Parent))
            return Problem.Invalid("The parent PBI is required.");

        if (string.IsNullOrWhiteSpace(request.Title) || request.Title.Trim().Length > TitleMax)
            return Problem.Invalid($"A title of 1 to {TitleMax} characters is required.");

        if (request.ClientRequestId is not null && (string.IsNullOrWhiteSpace(request.ClientRequestId) || request.ClientRequestId.Length > 200))
            return Problem.Invalid("A bug request identity must contain 1 to 200 characters.");

        return request.Priority is < 1 or > 4 ? Problem.Invalid("Priority is 1 to 4.") : null;
    }

    private static string? Text(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
