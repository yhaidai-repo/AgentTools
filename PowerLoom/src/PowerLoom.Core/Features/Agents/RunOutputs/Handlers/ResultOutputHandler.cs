using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// The run's result as a new row: a task's earlier results stay as its history.
public sealed class ResultOutputHandler : IRunOutputHandler
{
    public string Kind => "result";

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<ResultOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var result = read.Value;

        // An agent session's reply belongs to a run with no task.
        if (result.TaskId is not null && !await context.Db.LocalItems.AnyAsync(item => item.Id == result.TaskId, cancellation))
            return Outcome<AppliedOutput>.Failure(Problem.NotFound($"{result.TaskId} doesn't exist."));

        // A run has one result: one that is already stored (a commit the runner repeats, also one the runner's own journal recorded before
        // this one) is the answer, never a second row and never a refusal.
        var stored = await context.Db.RunResults.AsNoTracking().Where(row => row.RunId == context.RunId).Select(row => row.Status).SingleOrDefaultAsync(cancellation);

        if (stored is not null)
            return Outcome<AppliedOutput>.Success(AppliedOutput.Of(null, $"result: {stored}"));

        context.Db.RunResults.Add(new RunResult { RunId = context.RunId, TaskId = result.TaskId, PbiId = result.PbiId, Agent = result.Agent, Status = result.Status, Body = result.Body, Data = RawOrNull(result.Data), Evidence = RawOrNull(result.Evidence) });
        await context.Db.SaveChangesAsync(cancellation);

        return Outcome<AppliedOutput>.Success(AppliedOutput.Of(null, $"result: {result.Status}"));
    }

    private static string? RawOrNull(JsonElement? element) => element is { ValueKind: not JsonValueKind.Null } value ? OutputPayloads.Raw(value) : null;
}
