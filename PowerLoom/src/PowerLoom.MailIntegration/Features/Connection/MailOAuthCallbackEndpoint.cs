using System.Net;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Contracts;
using PowerLoom.Infrastructure.Http;
using PowerLoom.MailIntegration.Features.Connection.Models;
using Wolverine.Http;

namespace PowerLoom.MailIntegration.Features.Connection;

// Where a sign-in finishes (plan AD). Microsoft 365: the provider's redirect lands on the GET callback, reached from the browser, so it names
// no vault (the state does) and answers with a small page, not JSON. Gmail returns to Configuration's page instead, which hands the answer to the
// POST (with the service token). Neither names a vault, so they stay out of MailEndpoints, whose checks ask for one.
public static class MailOAuthCallbackEndpoint
{
    [WolverineGet("/api/mail/oauth/callback")]
    public static async Task<ContentHttpResult> Get(string? code, string? state, string? error, [FromServices] MailSignIn signIn, CancellationToken cancellation)
    {
        var completed = await signIn.CompleteAsync(state, code, error, cancellation);

        return TypedResults.Content(Page(completed), "text/html", System.Text.Encoding.UTF8);
    }

    [WolverinePost("/api/mail/oauth/complete")]
    public static async Task<Results<Ok<MailSignedIn>, ProblemHttpResult>> Complete(CompleteMailSignInRequest request, [FromServices] MailSignIn signIn, CancellationToken cancellation)
    {
        var completed = await signIn.CompleteAsync(request.State, request.Code, request.Error, cancellation);

        return completed.Ok ? TypedResults.Ok(new MailSignedIn(completed.Value!)) : completed.Problem.ToProblemResult();
    }

    private static string Page(Outcome<string> completed)
    {
        var message = completed.Ok ? $"{WebUtility.HtmlEncode(completed.Value)} is connected. You can close this tab and go back to Configuration." : WebUtility.HtmlEncode(completed.Problem.Detail);

        return $"<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>PowerLoom mail</title></head><body style=\"font-family:sans-serif;max-width:40rem;margin:4rem auto\"><h1>{(completed.Ok ? "Mailbox connected" : "Sign-in failed")}</h1><p>{message}</p></body></html>";
    }
}
