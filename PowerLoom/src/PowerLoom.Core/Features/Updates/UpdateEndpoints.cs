using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Features.Updates.Models;
using PowerLoom.Infrastructure.Http;
using Wolverine.Http;

namespace PowerLoom.Features.Updates;

// The web's update popup reads the status and requests an update; the host's updater (scripts/Update-PowerLoom.ps1)
// reports each check of the release branch and how an update goes, with its own key (UpdaterToken).
public static class UpdateEndpoints
{
    [WolverineGet("/api/update")]
    public static Task<UpdateStatus> Status(UpdateCoordinator updates, CancellationToken cancellation) => updates.StatusAsync(cancellation);

    [WolverinePost("/api/update/request")]
    public static async Task<Results<Ok<UpdateStatus>, ProblemHttpResult>> Request([FromBody] UpdateRequest? request, [FromServices] UpdateCoordinator updates, CancellationToken cancellation)
    {
        var requested = await updates.RequestAsync(request, cancellation);

        return requested.Ok ? TypedResults.Ok(requested.Value) : requested.Problem.ToProblemResult();
    }

    [WolverinePost("/api/update/replaced-edits/dismiss")]
    public static Task<UpdateStatus> DismissReplacedEdits([FromServices] UpdateCoordinator updates, CancellationToken cancellation) => updates.DismissReplacedEditsAsync(cancellation);

    [WolverinePut("/api/update/check")]
    public static async Task<Results<Ok<UpdateInstruction>, ProblemHttpResult>> ReportCheck(UpdateCheckReport report, [FromHeader(Name = UpdaterToken.Header)] string? token, UpdaterToken updater, UpdateCoordinator updates, CancellationToken cancellation)
    {
        var refusal = updater.Refusal(token);

        if (refusal is not null)
            return refusal.ToProblemResult();

        var instruction = await updates.ReportCheckAsync(report, cancellation);

        return instruction.Ok ? TypedResults.Ok(instruction.Value) : instruction.Problem.ToProblemResult();
    }

    [WolverinePut("/api/update/progress")]
    public static async Task<Results<Ok<UpdateStatus>, ProblemHttpResult>> ReportProgress(UpdateProgressReport report, [FromHeader(Name = UpdaterToken.Header)] string? token, UpdaterToken updater, UpdateCoordinator updates, CancellationToken cancellation)
    {
        var refusal = updater.Refusal(token);

        if (refusal is not null)
            return refusal.ToProblemResult();

        var status = await updates.ReportProgressAsync(report, cancellation);

        return status.Ok ? TypedResults.Ok(status.Value) : status.Problem.ToProblemResult();
    }
}
