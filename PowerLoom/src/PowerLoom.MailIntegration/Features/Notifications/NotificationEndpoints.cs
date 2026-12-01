using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Contracts;
using PowerLoom.Infrastructure.Http;
using PowerLoom.MailIntegration.Features.Notifications.Models;
using Wolverine.Http;

namespace PowerLoom.MailIntegration.Features.Notifications;

// What every app's corner popup reads: the unseen mails from the admin address of the vault it shows, and Dismiss.
public static class NotificationEndpoints
{
    [WolverineGet("/api/notifications")]
    public static Task<AdminMailNotices> Unseen(string vault, [FromServices] AdminMailNotifications notifications, CancellationToken cancellation) => notifications.UnseenAsync(vault, cancellation);

    [WolverinePost("/api/notifications/{id}/dismiss")]
    public static async Task<Results<NoContent, ProblemHttpResult>> Dismiss(long id, [FromServices] AdminMailNotifications notifications, CancellationToken cancellation)
    {
        var found = await notifications.DismissAsync(id, cancellation);

        return found ? TypedResults.NoContent() : Problem.NotFound("That notification doesn't exist.").ToProblemResult();
    }
}
