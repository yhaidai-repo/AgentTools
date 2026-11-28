using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Schedule.CalendarSync;
using PowerLoom.Features.Schedule.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Schedule;

public sealed class ScheduleService(
    PowerLoomDbContext db, ScheduleInputReader inputs, CapacityReader capacity, ScheduleStore store,
    ScheduleCalendarReader calendarReader, ScheduleCalendarWriter calendarWriter, TimeProvider clock)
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

        var sources = await SourcesAsync(vault, cancellation);

        return await ComputeAsync(vault, request, sources, Now, cancellation);
    }

    // Saves the forecast it computes and then writes the calendar, also when the saved slots stay as they are: an earlier
    // write may have failed, or an event may have been deleted in Google.
    public async Task<Outcome<ScheduleForecast>> SaveAsync(string vault, SaveScheduleRequest request, CancellationToken cancellation)
    {
        var sources = await SaveSourcesAsync(vault, request, cancellation);

        if (!sources.Ok)
            return Outcome<ScheduleForecast>.Failure(sources.Problem);

        var saved = await StoreAsync(vault, request, sources.Value, cancellation);

        if (saved.Ok)
            await WriteCalendarAsync(vault, sources.Value);

        return saved;
    }

    // What a save needs from the runner and Google. Ask before its transaction: both may take seconds to answer.
    public async Task<Outcome<ForecastSources>> SaveSourcesAsync(string vault, SaveScheduleRequest request, CancellationToken cancellation)
    {
        var problem = await SaveProblemAsync(request, cancellation);

        if (problem is not null)
            return Outcome<ForecastSources>.Failure(Problem.Invalid(problem));

        return Outcome<ForecastSources>.Success(await SourcesAsync(vault, cancellation));
    }

    // Writes the forecast computed from `sources`, unless that leaves the saved slots as they are. The caller writes the
    // calendar once this is committed.
    public async Task<Outcome<ScheduleForecast>> StoreAsync(string vault, SaveScheduleRequest request, ForecastSources sources, CancellationToken cancellation)
    {
        // Joins the caller's transaction when it has one (an applied proposal).
        await using var ownTransaction = db.Database.CurrentTransaction is null ? await db.Database.BeginTransactionAsync(cancellation) : null;

        await store.TakeTurnAsync(vault, cancellation);

        var now = Now;
        var computed = await ComputeAsync(vault, request, sources, now, cancellation);

        if (!computed.Ok || computed.Value.Diff.IsEmpty())
            return computed;

        await store.ReplaceAsync(computed.Value.Slots, ScheduleStore.SaveOf(vault, request, now), cancellation);

        if (ownTransaction is not null)
            await ownTransaction.CommitAsync(cancellation);

        return Outcome<ScheduleForecast>.Success(computed.Value with { Saved = true });
    }

    // The schedule is committed by now, so a caller that gave up waiting doesn't leave the calendar behind.
    public Task WriteCalendarAsync(string vault, ForecastSources sources) => calendarWriter.WriteAsync(vault, sources.Google, CancellationToken.None);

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

    private async Task<ForecastSources> SourcesAsync(string vault, CancellationToken cancellation)
    {
        var lanes = await capacity.ReadAsync(cancellation);
        var google = await calendarReader.ReadAsync(vault, clock.GetUtcNow(), cancellation);

        return new ForecastSources(lanes, google);
    }

    private async Task<Outcome<ScheduleForecast>> ComputeAsync(string vault, ForecastRequest request, ForecastSources sources, DateTime now, CancellationToken cancellation)
    {
        var context = await inputs.ContextAsync(vault, cancellation);
        var saved = await store.ReadAsync(vault, context, cancellation);
        var items = await inputs.ItemsAsync(vault, context.SprintPath, cancellation);
        var kept = MovedEvents.Apply(saved.Slots, sources.Google.Events);
        var locks = ForecastLocks.Effective(kept, request.Locks ?? [], items, now);

        if (!locks.Ok)
            return Outcome<ScheduleForecast>.Failure(locks.Problem);

        var ratios = new CalibrationRatios(request.Stages, request.UserTotal);
        var input = new ForecastInput(items, ratios, locks.Value, sources.Capacity.Lanes, context.WorkHours, context.SprintFinish, sources.Google.Busy);
        var forecast = ScheduleForecaster.Forecast(input, now);

        return forecast.Ok
            ? Outcome<ScheduleForecast>.Success(AnswerOf(forecast.Value, saved, sources))
            : Outcome<ScheduleForecast>.Failure(forecast.Problem);
    }

    private static ScheduleForecast AnswerOf(Forecast forecast, SavedWorkSchedule saved, ForecastSources sources)
    {
        var diff = ScheduleDiffer.Between(saved, forecast);

        var (lanes, source) = sources.Capacity;

        return new ScheduleForecast(forecast.Slots, forecast.Items, diff, lanes, source, sources.Google.Use, Saved: false);
    }
}
