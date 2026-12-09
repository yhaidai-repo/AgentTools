using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.ServiceToken;
using PowerLoom.MailIntegration.Features.Replies.Models;
using Wolverine.Http;

namespace PowerLoom.MailIntegration.Features.Replies;

// The reply to a task's mail, for the mail.reply action: send it now, or ask the user to.
public static class MailReplyEndpoints
{
    [WolverinePost("/api/mail/replies")]
    public static async Task<Results<Ok<SentMailReply>, ProblemHttpResult>> Send(MailReplyRequest request, [FromServices] MailReplyCallers callers, [FromServices] MailReplies replies, [FromServices] PersonActors personActors, [FromHeader(Name = FactProposalGuard.ActorHeader)] string? claimedActor, [FromHeader(Name = PersonActors.TokenHeader)] string? personToken, CancellationToken cancellation)
    {
        var sender = await callers.SenderOfAsync(personActors.Resolve(claimedActor, personToken), request.RunId, cancellation);

        if (!sender.Ok)
            return sender.Problem.ToProblemResult();

        return (await replies.SendAsync(request.TaskId, request.Text, sender.Value, request.RunId, cancellation)).ToResult();
    }

    [WolverinePost("/api/mail/replies/proposals")]
    public static async Task<Results<Ok<ProposedMailReply>, ProblemHttpResult>> Propose(MailReplyRequest request, [FromServices] MailReplyProposals proposals, [FromServices] PersonActors personActors, [FromHeader(Name = FactProposalGuard.ActorHeader)] string? claimedActor, [FromHeader(Name = PersonActors.TokenHeader)] string? personToken, CancellationToken cancellation)
    {
        var proposer = MailReplyCallers.NamedActorOf(personActors.Resolve(claimedActor, personToken));

        if (!proposer.Ok)
            return proposer.Problem.ToProblemResult();

        return (await proposals.ProposeAsync(request, proposer.Value, cancellation)).ToResult();
    }
}
