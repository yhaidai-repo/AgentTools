using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Npgsql;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Agents.RunOutputs;

// A run's commit step: its outputs in order, in one transaction with their journal row (the runner's old commitStep). A
// step the journal already holds answers from the journal and writes nothing; an output that is refused takes the whole
// step back, so a step is never half written. Once the step is committed, the person's tasks its PBI settings meet close.
public sealed class RunOutputsCommit(PowerLoomDbContext db, IEnumerable<IRunOutputHandler> handlers, SatisfiedTasksAfterCommit satisfiedTasks, ILogger<RunOutputsCommit> logger)
{
    private const int DeadlockAttempts = 4;
    private static readonly string[] BatchSteps = ["tasks", "refinement"];
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<Outcome<RunOutputsResult>> CommitAsync(long runId, RunOutputsRequest request, CancellationToken cancellation)
    {
        var problem = RequestProblem(runId, request) ?? await UnknownRunProblemAsync(runId, cancellation);

        if (problem is not null)
            return Outcome<RunOutputsResult>.Failure(problem);

        for (var attempt = 1; ; attempt++)
        {
            try
            {
                return await CommitOnceAsync(runId, request, cancellation);
            }
            catch (Exception error) when (IsDeadlock(error) && attempt < DeadlockAttempts)
            {
                logger.LogWarning("RUN-{RunId} step {StepKey} lost a deadlock; trying again ({Attempt})", runId, request.StepKey, attempt);
                db.ChangeTracker.Clear();
            }
        }
    }

    private async Task<Outcome<RunOutputsResult>> CommitOnceAsync(long runId, RunOutputsRequest request, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var context = new OutputContext(runId, db);
        var answer = await CommitInTransactionAsync(context, request, cancellation);

        if (!answer.Ok)
            return answer;

        await transaction.CommitAsync(cancellation);
        await satisfiedTasks.CloseMetAsync(context.SettingsPbis, cancellation);

        return answer;
    }

    // Two steps that lock the same things in another order (a flow node's key, an item number's counter) can lose a deadlock: the loser starts again.
    private static bool IsDeadlock(Exception error) => (error as PostgresException ?? error.InnerException as PostgresException)?.SqlState == PostgresErrorCodes.DeadlockDetected;

    private async Task<Outcome<RunOutputsResult>> CommitInTransactionAsync(OutputContext context, RunOutputsRequest request, CancellationToken cancellation)
    {
        if (!IsJournaled(request))
            return await ApplyAsync(context, request, cancellation);

        await RunOutputJournal.LockAsync(db, request.RootRunId!.Value, request.StepKey!, cancellation);

        var stored = await RunOutputJournal.FindAsync(db, request.RootRunId.Value, request.StepKey!, cancellation);

        if (stored is not null)
            return await ReplayAsync(context.RunId, request, stored, cancellation);

        var refusal = await LegacyJournalProblemAsync(request, cancellation);

        return refusal is null ? await ApplyAndRecordAsync(context, request, cancellation) : Outcome<RunOutputsResult>.Failure(refusal);
    }

    // A commit that crashed under the old runner journal (one `task:<hash>` step per task) wrote some tasks already; the batch that replaces
    // those steps cannot know which, so a resume would make them again: the run fails with the reason instead.
    private async Task<Problem?> LegacyJournalProblemAsync(RunOutputsRequest request, CancellationToken cancellation)
    {
        if (!BatchSteps.Contains(request.StepKey))
            return null;

        var rootRunId = request.RootRunId!.Value;
        var legacy = await db.Database.SqlQuery<int>($"select 1 as \"Value\" from agent_commit_step where root_run_id = {rootRunId} and step_key like 'task:%' limit 1").ToListAsync(cancellation);

        return legacy.Count == 0 ? null : Problem.Conflict($"The commit of RUN-{rootRunId} began before tasks were committed in one step, so what it already wrote cannot be told from what is still to write. Re-run the task from scratch instead of continuing this commit.");
    }

    private async Task<Outcome<RunOutputsResult>> ApplyAndRecordAsync(OutputContext context, RunOutputsRequest request, CancellationToken cancellation)
    {
        var applied = await ApplyAsync(context, request, cancellation);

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

    private async Task<Outcome<RunOutputsResult>> ApplyAsync(OutputContext context, RunOutputsRequest request, CancellationToken cancellation)
    {
        var results = new List<JsonElement>();
        var lines = new List<string>();

        foreach (var output in request.Outputs)
        {
            var payload = context.Aliases.Count == 0 ? output.Payload : JsonDocument.Parse(ItemAliases.Resolve(output.Payload.GetRawText(), context.Aliases)).RootElement;
            var applied = await HandlerOf(output.Kind)!.ApplyAsync(context, payload, cancellation);

            if (!applied.Ok)
                return Outcome<RunOutputsResult>.Failure(applied.Problem);

            results.Add(JsonSerializer.SerializeToElement(applied.Value.Value, Json));
            lines.AddRange(applied.Value.Lines);
        }

        await RunOutputLines.AppendAsync(db, context.RunId, lines, cancellation);

        return Outcome<RunOutputsResult>.Success(new RunOutputsResult(false, results, lines));
    }

    private static string ContentHashOf(RunOutputsRequest request)
    {
        var content = string.Join("|", request.Outputs.Select(output => $"{output.Kind}:{output.Payload.GetRawText()}"));

        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(content)));
    }

    private static bool HasStepKey(RunOutputsRequest request) => request.RootRunId is not null && !string.IsNullOrWhiteSpace(request.StepKey);

    private bool IsJournaled(RunOutputsRequest request) => HasStepKey(request) && request.Outputs.Any(output => HandlerOf(output.Kind)!.IsJournaled);

    private bool NeedsStepKey(RunOutputsRequest request) => request.Outputs.Any(output => HandlerOf(output.Kind)!.IsJournaled && !HandlerOf(output.Kind)!.JournalIsOptional);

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
        if (NeedsStepKey(request) && !HasStepKey(request))
            return Problem.Invalid("These outputs are journaled: send the step's rootRunId and stepKey.");

        return request.Outputs.Any(output => HandlerOf(output.Kind)!.NeedsRun) && runId <= 0 ? Problem.Invalid("These outputs belong to a run: the run id must be above 0.") : null;
    }
}
