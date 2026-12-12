using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Infrastructure.ServiceToken;

namespace PowerLoom.Api.Tests.ServiceToken;

// Runs before the API's own middleware and gives every request the service token, as PowerLoom's callers do; a request marked
// anonymous (the token tests) or carrying an Authorization of its own is left as it is. A request acting as "human" also gets the
// person token, as the person-facing apps send it, unless it carries NoPersonTokenMarker or a person token of its own.
public sealed class ServiceTokenForTests : IStartupFilter
{
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next)
    {
        return app =>
        {
            app.Use(SendTokenAsync);
            next(app);
        };
    }

    private static Task SendTokenAsync(HttpContext context, Func<Task> next)
    {
        if (!context.Request.Headers.Remove(PowerLoomHost.AnonymousMarker) && !context.Request.Headers.ContainsKey("Authorization"))
        {
            context.Request.Headers.Authorization = $"Bearer {PowerLoomHost.ServiceToken}";
        }

        AddPersonToken(context.Request);

        return next();
    }

    private static void AddPersonToken(HttpRequest request)
    {
        var withoutToken = request.Headers.Remove(PowerLoomHost.NoPersonTokenMarker);

        if (withoutToken || request.Headers.ContainsKey(PersonActors.TokenHeader) || request.Headers[FactProposalGuard.ActorHeader] != FactProposalGuard.Person)
        {
            return;
        }

        request.Headers[PersonActors.TokenHeader] = PowerLoomHost.PersonToken;
    }
}
