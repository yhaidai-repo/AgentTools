using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;

namespace PowerLoom.Api.Tests.ServiceToken;

// Runs before the API's own middleware and gives every request the service token, as PowerLoom's callers do; a request marked
// anonymous (the token tests) or carrying an Authorization of its own is left as it is.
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

        return next();
    }
}
