using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Infrastructure.Http;
using PowerLoom.MailIntegration.Features.Inbox.Review.Models;
using Wolverine.Http;

namespace PowerLoom.MailIntegration.Features.Inbox.Review;

// The author's side of the problem report inbox: read the received reports, then approve or dismiss each.
public static class ReceivedReportEndpoints
{
    [WolverineGet("/api/problem-reports/received")]
    public static Task<List<ReceivedReportSummary>> List(string? status, [FromServices] ReceivedReportQueries reports, CancellationToken cancellation) => reports.ListAsync(status, cancellation);

    [WolverineGet("/api/problem-reports/received/{id}")]
    public static async Task<Results<Ok<ReceivedReportDetail>, ProblemHttpResult>> Detail(Guid id, [FromServices] ReceivedReportQueries reports, CancellationToken cancellation)
    {
        return (await reports.DetailAsync(id, cancellation)).ToResult();
    }

    // Always an attachment: a reporter's file is saved, never opened as a page of PowerLoom's.
    [WolverineGet("/api/problem-reports/received/{id}/files/{fileId}")]
    public static async Task<Results<FileContentHttpResult, ProblemHttpResult>> Download(Guid id, Guid fileId, [FromServices] ReceivedReportQueries reports, CancellationToken cancellation)
    {
        var file = await reports.FileAsync(id, fileId, cancellation);

        if (!file.Ok)
            return file.Problem.ToProblemResult();

        return TypedResults.File(file.Value.Content, file.Value.MediaType, file.Value.Name);
    }

    [WolverinePost("/api/problem-reports/received/{id}/approve")]
    public static async Task<Results<Ok<ApprovedReport>, ProblemHttpResult>> Approve(Guid id, ApproveReportRequest request, [FromServices] ReportApproval approval, CancellationToken cancellation)
    {
        return (await approval.ApproveAsync(id, request, cancellation)).ToResult();
    }

    [WolverinePost("/api/problem-reports/received/{id}/dismiss")]
    public static async Task<Results<NoContent, ProblemHttpResult>> Dismiss(Guid id, [FromServices] ReportDismissal dismissal, CancellationToken cancellation)
    {
        var problem = await dismissal.DismissAsync(id, cancellation);

        if (problem is not null)
            return problem.ToProblemResult();

        return TypedResults.NoContent();
    }
}
