using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Features.Schedule.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using Wolverine.Http;

namespace PowerLoom.Features.Schedule;

// The vault's schedule, for the scheduling actions and the pages: read, forecast (a preview) and save.
public static class ScheduleEndpoints
{
    public static Task<ProblemDetails> ValidateAsync(string vault, PowerLoomDbContext db, CancellationToken cancellation) => VaultChecks.NotAVaultAsync(vault, db, cancellation);

    [WolverineGet("/api/vaults/{vault}/schedule")]
    public static Task<SavedSchedule> Read(string vault, ScheduleService schedule, CancellationToken cancellation) => schedule.ReadAsync(vault, cancellation);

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
}
