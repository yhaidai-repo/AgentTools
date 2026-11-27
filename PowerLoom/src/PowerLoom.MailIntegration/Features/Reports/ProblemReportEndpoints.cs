using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Infrastructure.Attachments;
using PowerLoom.Infrastructure.Http;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Features.Reports.Models;
using Wolverine.Http;

namespace PowerLoom.MailIntegration.Features.Reports;

// A chat's problem report: first a draft that shows the exact mail, then a second call that sends that draft.
public static class ProblemReportEndpoints
{
    [WolverinePost("/api/problem-reports/drafts")]
    public static async Task<Results<Ok<ProblemReportDraftSummary>, ProblemHttpResult>> Draft([FromForm] string? report, IFormFileCollection files, [FromServices] ProblemReportDrafts drafts, CancellationToken cancellation)
    {
        var uploads = await FormUploads.ReadAsync(files, cancellation);

        return (await drafts.CreateAsync(report, uploads, cancellation)).ToResult();
    }

    [WolverinePost("/api/problem-reports/{id}/send")]
    public static async Task<Results<Ok<MailServerCheck>, ProblemHttpResult>> Send(Guid id, [FromServices] ProblemReportSending sending, CancellationToken cancellation)
    {
        return (await sending.SendAsync(id, cancellation)).ToResult();
    }
}
