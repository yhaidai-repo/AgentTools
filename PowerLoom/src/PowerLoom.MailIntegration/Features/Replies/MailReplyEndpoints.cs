using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Infrastructure.Http;
using PowerLoom.MailIntegration.Features.Replies.Models;
using Wolverine.Http;

namespace PowerLoom.MailIntegration.Features.Replies;

// The reply to a task's mail, for the mail.reply action: send it now, or ask the user to.
public static class MailReplyEndpoints
{
    [WolverinePost("/api/mail/replies")]
    public static async Task<Results<Ok<SentMailReply>, ProblemHttpResult>> Send(MailReplyRequest request, [FromServices] MailReplyCallers callers, [FromServices] MailReplies replies, [FromHeader(Name = FactProposalGuard.ActorHeader)] string? actor, CancellationToken cancellation)
    {
        var sender = await callers.SenderOfAsync(actor, request.RunId, cancellation);

        if (!sender.Ok)
            return sender.Problem.ToProblemResult();

        return (await replies.SendAsync(request.TaskId, request.Text, sender.Value, request.RunId, cancellation)).ToResult();
    }

    [WolverinePost("/api/mail/replies/proposals")]
    public static async Task<Results<Ok<ProposedMailReply>, ProblemHttpResult>> Propose(MailReplyRequest request, [FromServices] MailReplyProposals proposals, [FromHeader(Name = FactProposalGuard.ActorHeader)] string? actor, CancellationToken cancellation)
    {
        var proposer = MailReplyCallers.NamedActorOf(actor);

        if (!proposer.Ok)
            return proposer.Problem.ToProblemResult();

        return (await proposals.ProposeAsync(request, proposer.Value, cancellation)).ToResult();
    }
}
