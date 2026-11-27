using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Infrastructure.Http;
using PowerLoom.MailIntegration.Features.Inbox.Review.Models;
using PowerLoom.MailIntegration.Settings;
using Wolverine.Http;

namespace PowerLoom.MailIntegration.Features.Inbox.Review;

// Where the records of approved problem reports go, for the whole PowerLoom (only the author's install receives reports).
public static class ReportRecordSettingsEndpoints
{
    [WolverineGet("/api/problem-reports/record-settings")]
    public static Task<ProblemReportRecordsSetting> Get([FromServices] ProblemReportRecordSettings settings, CancellationToken cancellation) => settings.ReadAsync(cancellation);

    [WolverinePut("/api/problem-reports/record-settings")]
    public static async Task<Results<Ok<ProblemReportRecordsSetting>, ProblemHttpResult>> Save(SaveRecordSettingsRequest request, [FromServices] ProblemReportRecordSettings settings, CancellationToken cancellation)
    {
        return (await settings.SaveAsync(request, cancellation)).ToResult();
    }
}
