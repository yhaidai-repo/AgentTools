using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Infrastructure.Http;
using PowerLoom.MailIntegration.Features.Senders.Models;
using Wolverine.Http;

namespace PowerLoom.MailIntegration.Features.Senders;

// Settings → Mail, for the whole PowerLoom: the mailboxes PowerLoom's own mail can go from and the default one.
public static class MailSendersEndpoints
{
    [WolverineGet("/api/mail/senders")]
    public static Task<MailSendersSummary> List([FromServices] MailSenders senders, CancellationToken cancellation) => senders.SummaryAsync(cancellation);

    [WolverinePut("/api/mail/default")]
    public static async Task<Results<Ok<MailSendersSummary>, ProblemHttpResult>> Choose(SetMailDefaultRequest request, [FromServices] MailSenders senders, CancellationToken cancellation)
    {
        return (await senders.ChooseAsync(request, cancellation)).ToResult();
    }
}
