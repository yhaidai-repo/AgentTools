using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.GoogleDriveIntegration.Features.Calendar.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using Wolverine.Http;

namespace PowerLoom.GoogleDriveIntegration.Features.Calendar;

public static class GoogleCalendarEndpoints
{
    public static Task<ProblemDetails> ValidateAsync(string vault, PowerLoomDbContext db, CancellationToken cancellation) => VaultChecks.NotAVaultAsync(vault, db, cancellation);

    [WolverinePut("/api/vaults/{vault}/google-calendar")]
    public static async Task<Ok<GoogleCalendarSummary>> Save(string vault, SaveGoogleCalendarRequest request, GoogleCalendarConnection connection, CancellationToken cancellation)
    {
        return TypedResults.Ok(await connection.SaveAsync(vault, request, cancellation));
    }

    [WolverinePost("/api/vaults/{vault}/google-calendar/calendar")]
    public static async Task<Results<Ok<GoogleCalendarSummary>, ProblemHttpResult>> CreateCalendar(string vault, [FromServices] GoogleCalendarConnection connection, CancellationToken cancellation)
    {
        var outcome = await connection.CreateCalendarAsync(vault, cancellation);

        return outcome.Ok ? TypedResults.Ok(outcome.Value!) : outcome.Problem!.ToProblemResult();
    }
}
