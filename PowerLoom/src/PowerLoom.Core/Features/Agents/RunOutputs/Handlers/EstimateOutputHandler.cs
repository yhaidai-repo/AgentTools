using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Features.Pbis.Notes;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// The run's estimate as a new row; earlier estimates stay as history. A task with a PBI estimates the PBI, one without the task.
public sealed class EstimateOutputHandler : IRunOutputHandler
{
    public string Kind => "estimate";

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<EstimateOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var estimate = read.Value;
        var exists = estimate.PbiId is { } id ? await context.Db.WorkItems.AnyAsync(row => row.AdoId == id, cancellation) : await context.Db.LocalItems.AnyAsync(item => item.Id == estimate.TaskId, cancellation);

        if (!exists)
            return Outcome<AppliedOutput>.Failure(Problem.NotFound(estimate.PbiId is null ? $"{estimate.TaskId} doesn't exist." : $"PBI-{estimate.PbiId} isn't in PowerLoom."));

        var stages = estimate.Stages is null ? null : NoteJson.Serialize(estimate.Stages);

        if (estimate.PbiId is { } pbiId)
            context.Db.PbiEstimates.Add(new PbiEstimate { PbiId = pbiId, RunId = context.RunId, Agent = estimate.Agent, HumanHours = estimate.HumanHours, AgentHours = estimate.AgentHours, UserHours = estimate.UserHours, Stages = stages, Complexity = estimate.Complexity, Confidence = estimate.Confidence, Basis = estimate.Basis });
        else
            context.Db.TaskEstimates.Add(new TaskEstimate { TaskId = estimate.TaskId, RunId = context.RunId, Agent = estimate.Agent, HumanHours = estimate.HumanHours, AgentHours = estimate.AgentHours, UserHours = estimate.UserHours, Stages = stages, Complexity = estimate.Complexity, Confidence = estimate.Confidence, Basis = estimate.Basis });

        await context.Db.SaveChangesAsync(cancellation);

        return Outcome<AppliedOutput>.Success(AppliedOutput.Of(null, estimate.PbiId is null ? $"{estimate.TaskId} estimate" : $"PBI-{estimate.PbiId} estimate"));
    }
}
