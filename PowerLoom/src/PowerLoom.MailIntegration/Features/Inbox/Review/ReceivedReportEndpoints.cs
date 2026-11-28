using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Net.Http.Headers;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Infrastructure.Http;
using PowerLoom.MailIntegration.Features.Inbox.Review.Models;
using Wolverine.Http;

namespace PowerLoom.MailIntegration.Features.Inbox.Review;

// The author's side of the problem report inbox: read the received reports, then approve or dismiss each. Reading needs the
// service token too (ServiceTokenMiddleware); deciding also needs a person as the actor (ReportDecisionGuard).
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
    public static async Task<Results<FileContentHttpResult, ProblemHttpResult>> Download(Guid id, Guid fileId, HttpContext context, [FromServices] ReceivedReportQueries reports, CancellationToken cancellation)
    {
        var file = await reports.FileAsync(id, fileId, cancellation);

        if (!file.Ok)
            return file.Problem.ToProblemResult();

        context.Response.Headers[HeaderNames.XContentTypeOptions] = "nosniff";

        return TypedResults.File(file.Value.Content, ReceivedFileTypes.DownloadTypeOf(file.Value.Name, file.Value.MediaType), file.Value.Name);
    }

    [WolverinePost("/api/problem-reports/received/{id}/approve")]
    public static async Task<Results<Ok<ApprovedReport>, ProblemHttpResult>> Approve(Guid id, ApproveReportRequest request, [FromHeader(Name = FactProposalGuard.ActorHeader)] string? actor, [FromServices] ReportApproval approval, CancellationToken cancellation)
    {
        var refused = ReportDecisionGuard.ProblemOf(actor);

        if (refused is not null)
            return refused.ToProblemResult();

        return (await approval.ApproveAsync(id, request, cancellation)).ToResult();
    }

    [WolverinePost("/api/problem-reports/received/{id}/dismiss")]
    public static async Task<Results<NoContent, ProblemHttpResult>> Dismiss(Guid id, [FromHeader(Name = FactProposalGuard.ActorHeader)] string? actor, [FromServices] ReportDismissal dismissal, CancellationToken cancellation)
    {
        var problem = ReportDecisionGuard.ProblemOf(actor) ?? await dismissal.DismissAsync(id, cancellation);

        if (problem is not null)
            return problem.ToProblemResult();

        return TypedResults.NoContent();
    }

    [WolverinePost("/api/problem-reports/received/{id}/reply")]
    public static async Task<Results<Ok<SentReportReply>, ProblemHttpResult>> Reply(Guid id, SendReportReplyRequest request, [FromHeader(Name = FactProposalGuard.ActorHeader)] string? actor, [FromServices] ReportReplyDelivery delivery, CancellationToken cancellation)
    {
        var refused = ReportDecisionGuard.ProblemOf(actor);

        if (refused is not null)
            return refused.ToProblemResult();

        return (await delivery.ResendAsync(id, request.Reply, cancellation)).ToResult();
    }
}
