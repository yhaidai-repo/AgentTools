using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Schedule.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Schedule;

public sealed class ScheduleService(PowerLoomDbContext db, ScheduleInputReader inputs, CapacityReader capacity, ScheduleStore store, TimeProvider clock)
{
    public async Task<SavedWorkSchedule> ReadAsync(string vault, CancellationToken cancellation)
    {
        var context = await inputs.ContextAsync(vault, cancellation);

        return await store.ReadAsync(vault, context, cancellation);
    }

    // Writes nothing.
    public async Task<Outcome<ScheduleForecast>> ForecastAsync(string vault, ForecastRequest request, CancellationToken cancellation)
    {
        var problem = ForecastRequestRules.ProblemOf(request);

        if (problem is not null)
            return Outcome<ScheduleForecast>.Failure(Problem.Invalid(problem));

        var lanes = await capacity.ReadAsync(cancellation);

        return await ComputeAsync(vault, request, lanes, Now, cancellation);
    }

    // Saves the forecast it computes, unless that leaves the saved slots as they are.
    public async Task<Outcome<ScheduleForecast>> SaveAsync(string vault, SaveScheduleRequest request, CancellationToken cancellation)
    {
        var problem = await SaveProblemAsync(request, cancellation);

        if (problem is not null)
            return Outcome<ScheduleForecast>.Failure(Problem.Invalid(problem));

        // Asked before the transaction: the runner may take seconds to answer.
        var lanes = await capacity.ReadAsync(cancellation);

        // Joins the caller's transaction when it has one (an applied proposal).
        await using var ownTransaction = db.Database.CurrentTransaction is null ? await db.Database.BeginTransactionAsync(cancellation) : null;

        await store.TakeTurnAsync(vault, cancellation);

        var now = Now;
        var computed = await ComputeAsync(vault, request, lanes, now, cancellation);

        if (!computed.Ok || computed.Value.Diff.IsEmpty())
            return computed;

        await store.ReplaceAsync(computed.Value.Slots, ScheduleStore.SaveOf(vault, request, now), cancellation);

        if (ownTransaction is not null)
            await ownTransaction.CommitAsync(cancellation);

        return Outcome<ScheduleForecast>.Success(computed.Value with { Saved = true });
    }

    public async Task<string?> SaveProblemAsync(SaveScheduleRequest request, CancellationToken cancellation)
    {
        var problem = ForecastRequestRules.ProblemOf(request);

        if (problem is not null)
            return problem;

        if (string.IsNullOrWhiteSpace(request.Actor))
            return "Say who saves the schedule: actor.";

        if (request.RunId is { } runId && !await db.AgentRuns.AnyAsync(run => run.Id == runId, cancellation))
            return $"Run {runId} doesn't exist.";

        return null;
    }

    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    private async Task<Outcome<ScheduleForecast>> ComputeAsync(string vault, ForecastRequest request, Capacity lanes, DateTime now, CancellationToken cancellation)
    {
        var context = await inputs.ContextAsync(vault, cancellation);
        var saved = await store.ReadAsync(vault, context, cancellation);
        var items = await inputs.ItemsAsync(vault, context.SprintPath, cancellation);
        var locks = ForecastLocks.Effective(saved.Slots, request.Locks ?? [], items, now);

        if (!locks.Ok)
            return Outcome<ScheduleForecast>.Failure(locks.Problem);

        var ratios = new CalibrationRatios(request.Stages, request.UserTotal);
        var input = new ForecastInput(items, ratios, locks.Value, lanes.Lanes, context.WorkHours, context.SprintFinish);
        var forecast = ScheduleForecaster.Forecast(input, now);

        return forecast.Ok
            ? Outcome<ScheduleForecast>.Success(AnswerOf(forecast.Value, saved, lanes))
            : Outcome<ScheduleForecast>.Failure(forecast.Problem);
    }

    private static ScheduleForecast AnswerOf(Forecast forecast, SavedWorkSchedule saved, Capacity lanes)
    {
        var diff = ScheduleDiffer.Between(saved, forecast);

        return new ScheduleForecast(forecast.Slots, forecast.Items, diff, lanes.Lanes, lanes.Source, Saved: false);
    }
}
