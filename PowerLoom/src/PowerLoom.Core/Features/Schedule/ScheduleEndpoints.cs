using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Features.Schedule.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using Wolverine.Http;

namespace PowerLoom.Features.Schedule;

// The vault's schedule, for the scheduling actions and the pages: read, forecast (a preview), save, and propose a save to
// the user.
public static class ScheduleEndpoints
{
    public static Task<ProblemDetails> ValidateAsync(string vault, PowerLoomDbContext db, CancellationToken cancellation) => VaultChecks.NotAVaultAsync(vault, db, cancellation);

    [WolverineGet("/api/vaults/{vault}/schedule")]
    public static Task<SavedWorkSchedule> Read(string vault, ScheduleService schedule, CancellationToken cancellation) => schedule.ReadAsync(vault, cancellation);

    [WolverinePost("/api/vaults/{vault}/schedule/forecast")]
    public static async Task<Results<Ok<ScheduleForecast>, ProblemHttpResult>> Forecast(string vault, ForecastRequest request, ScheduleService schedule, CancellationToken cancellation)
    {
        var forecast = await schedule.ForecastAsync(vault, request, cancellation);

        return forecast.ToResult();
    }

    [WolverinePut("/api/vaults/{vault}/schedule")]
    public static async Task<Results<Ok<ScheduleForecast>, ProblemHttpResult>> Save(string vault, SaveScheduleRequest request, ScheduleService schedule, CancellationToken cancellation)
    {
        var saved = await schedule.SaveAsync(vault, request, cancellation);

        return saved.ToResult();
    }

    [WolverinePost("/api/vaults/{vault}/schedule/proposals")]
    public static async Task<Results<Ok<ProposedSchedule>, ProblemHttpResult>> Propose(string vault, SaveScheduleRequest request, ScheduleProposals proposals, CancellationToken cancellation)
    {
        var proposed = await proposals.ProposeAsync(vault, request, cancellation);

        return proposed.ToResult();
    }
}
