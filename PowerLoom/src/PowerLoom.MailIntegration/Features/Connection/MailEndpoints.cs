using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Contracts;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Features.Connection.Models;
using PowerLoom.MailIntegration.Features.Senders;
using PowerLoom.Persistence;
using Wolverine.Http;

namespace PowerLoom.MailIntegration.Features.Connection;

// Configuration → integrations → Mail (plan AD): the minimal API the page needs.
public static class MailEndpoints
{
    public static Task<ProblemDetails> ValidateAsync(string vault, PowerLoomDbContext db, CancellationToken cancellation) => VaultChecks.NotAVaultAsync(vault, db, cancellation);

    [WolverineGet("/api/vaults/{vault}/mail")]
    public static async Task<Ok<MailSummary>> Get(string vault, MailConnection connection, CancellationToken cancellation)
    {
        return TypedResults.Ok(await connection.SummaryAsync(vault, cancellation));
    }

    [WolverinePut("/api/vaults/{vault}/mail/oauth")]
    public static async Task<Ok<MailSummary>> SaveOAuth(string vault, SaveMailOAuthRequest request, MailConnection connection, CancellationToken cancellation)
    {
        await connection.SaveOAuthAsync(vault, request, cancellation);

        return TypedResults.Ok(await connection.SummaryAsync(vault, cancellation));
    }

    [WolverinePut("/api/vaults/{vault}/mail/mailboxes")]
    public static async Task<Results<Ok<MailboxSummary>, ProblemHttpResult>> SaveMailbox(string vault, SaveMailboxRequest request, MailConnection connection, CancellationToken cancellation)
    {
        var saved = await connection.SaveMailboxAsync(vault, request, cancellation);

        return saved.Ok ? TypedResults.Ok(saved.Value) : saved.Problem.ToProblemResult();
    }

    [WolverineDelete("/api/vaults/{vault}/mail/mailboxes/{id}")]
    public static async Task<Results<Ok<MailSummary>, ProblemHttpResult>> RemoveMailbox(string vault, string id, [FromServices] MailConnection connection, CancellationToken cancellation)
    {
        var removed = await connection.RemoveMailboxAsync(vault, id, cancellation);

        return removed.Ok ? TypedResults.Ok(await connection.SummaryAsync(vault, cancellation)) : removed.Problem.ToProblemResult();
    }

    [WolverinePost("/api/vaults/{vault}/mail/mailboxes/{id}/test")]
    public static async Task<Results<Ok<MailboxCheck>, ProblemHttpResult>> Test(string vault, string id, [FromServices] MailConnection connection, CancellationToken cancellation)
    {
        var checkedMailbox = await connection.TestAsync(vault, id, cancellation);

        return checkedMailbox.Ok ? TypedResults.Ok(checkedMailbox.Value) : checkedMailbox.Problem.ToProblemResult();
    }

    [WolverinePost("/api/vaults/{vault}/mail/mailboxes/{id}/test-mail")]
    public static async Task<Results<Ok<MailServerCheck>, ProblemHttpResult>> TestMail(string vault, string id, [FromServices] TestMails testMails, CancellationToken cancellation)
    {
        return (await testMails.SendAsync(vault, id, cancellation)).ToResult();
    }

    [WolverinePost("/api/vaults/{vault}/mail/mailboxes/{id}/authorize")]
    public static async Task<Results<Ok<MailAuthorizeUrl>, ProblemHttpResult>> Authorize(string vault, string id, AuthorizeMailboxRequest request, [FromServices] MailSignIn signIn, CancellationToken cancellation)
    {
        var authorize = await signIn.AuthorizeAsync(vault, id, request.RedirectUri, cancellation);

        return authorize.Ok ? TypedResults.Ok(authorize.Value) : authorize.Problem.ToProblemResult();
    }
}
