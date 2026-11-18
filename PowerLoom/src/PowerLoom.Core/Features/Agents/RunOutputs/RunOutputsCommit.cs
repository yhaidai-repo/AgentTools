using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Agents.RunOutputs;

// A run's commit step: its outputs in order, in one transaction with their journal row (the runner's old commitStep). A
// step the journal already holds answers from the journal and writes nothing; an output that is refused takes the whole
// step back, so a step is never half written.
public sealed class RunOutputsCommit(PowerLoomDbContext db, IEnumerable<IRunOutputHandler> handlers, ILogger<RunOutputsCommit> logger)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<Outcome<RunOutputsResult>> CommitAsync(long runId, RunOutputsRequest request, CancellationToken cancellation)
    {
        var problem = RequestProblem(runId, request) ?? await UnknownRunProblemAsync(runId, cancellation);

        if (problem is not null)
            return Outcome<RunOutputsResult>.Failure(problem);

        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var answer = await CommitInTransactionAsync(runId, request, cancellation);

        if (answer.Ok)
            await transaction.CommitAsync(cancellation);

        return answer;
    }

    private async Task<Outcome<RunOutputsResult>> CommitInTransactionAsync(long runId, RunOutputsRequest request, CancellationToken cancellation)
    {
        if (!IsJournaled(request))
            return await ApplyAsync(runId, request, cancellation);

        await RunOutputJournal.LockAsync(db, request.RootRunId!.Value, request.StepKey!, cancellation);

        var stored = await RunOutputJournal.FindAsync(db, request.RootRunId.Value, request.StepKey!, cancellation);

        return stored is null ? await ApplyAndRecordAsync(runId, request, cancellation) : await ReplayAsync(runId, request, stored, cancellation);
    }

    private async Task<Outcome<RunOutputsResult>> ApplyAndRecordAsync(long runId, RunOutputsRequest request, CancellationToken cancellation)
    {
        var applied = await ApplyAsync(runId, request, cancellation);

        if (applied.Ok)
            await RunOutputJournal.RecordAsync(db, request.RootRunId!.Value, request.StepKey!, new StoredStep(applied.Value.Results, applied.Value.Lines, ContentHashOf(request)), cancellation);

        return applied;
    }

    // The stored answer stands whatever the retry carries (a retried draft may differ in timestamps or order); a retry whose content
    // really changed is logged, since the runner does not look at `Replayed`.
    private async Task<Outcome<RunOutputsResult>> ReplayAsync(long runId, RunOutputsRequest request, StoredStep stored, CancellationToken cancellation)
    {
        if (stored.ContentHash is not null && stored.ContentHash != ContentHashOf(request))
            logger.LogWarning("RUN-{RunId} step {StepKey} ({Kinds}) was sent again with other content; the stored result is returned", runId, request.StepKey, string.Join(", ", request.Outputs.Select(output => output.Kind)));

        await RunOutputLines.AppendAsync(db, runId, stored.Lines, cancellation);

        return Outcome<RunOutputsResult>.Success(new RunOutputsResult(true, stored.Results, stored.Lines));
    }

    private async Task<Outcome<RunOutputsResult>> ApplyAsync(long runId, RunOutputsRequest request, CancellationToken cancellation)
    {
        var context = new OutputContext(runId, db);
        var results = new List<JsonElement>();
        var lines = new List<string>();

        foreach (var output in request.Outputs)
        {
            var applied = await HandlerOf(output.Kind)!.ApplyAsync(context, output.Payload, cancellation);

            if (!applied.Ok)
                return Outcome<RunOutputsResult>.Failure(applied.Problem);

            results.Add(JsonSerializer.SerializeToElement(applied.Value.Value, Json));
            lines.AddRange(applied.Value.Lines);
        }

        await RunOutputLines.AppendAsync(db, runId, lines, cancellation);

        return Outcome<RunOutputsResult>.Success(new RunOutputsResult(false, results, lines));
    }

    private static string ContentHashOf(RunOutputsRequest request)
    {
        var content = string.Join("|", request.Outputs.Select(output => $"{output.Kind}:{output.Payload.GetRawText()}"));

        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(content)));
    }

    private bool IsJournaled(RunOutputsRequest request) => request.Outputs.Any(output => HandlerOf(output.Kind)!.IsJournaled);

    private IRunOutputHandler? HandlerOf(string kind) => handlers.FirstOrDefault(handler => handler.Kind == kind);

    private async Task<Problem?> UnknownRunProblemAsync(long runId, CancellationToken cancellation)
    {
        if (runId <= 0 || await db.AgentRuns.AnyAsync(run => run.Id == runId, cancellation))
            return null;

        return Problem.NotFound($"RUN-{runId} doesn't exist.");
    }

    private Problem? RequestProblem(long runId, RunOutputsRequest request)
    {
        var unknown = request.Outputs.Select(output => output.Kind).FirstOrDefault(kind => HandlerOf(kind) is null);

        if (unknown is not null)
            return Problem.Invalid($"Unknown run output kind {unknown}; one of: {string.Join(", ", handlers.Select(handler => handler.Kind))}.");
        if (request.Outputs.Count == 0)
            return Problem.Invalid("A commit step needs at least one output.");
        if (IsJournaled(request) && (request.RootRunId is null || string.IsNullOrWhiteSpace(request.StepKey)))
            return Problem.Invalid("These outputs are journaled: send the step's rootRunId and stepKey.");

        return request.Outputs.Any(output => HandlerOf(output.Kind)!.NeedsRun) && runId <= 0 ? Problem.Invalid("These outputs belong to a run: the run id must be above 0.") : null;
    }
}
