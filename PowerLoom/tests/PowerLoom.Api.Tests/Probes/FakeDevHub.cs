using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;

namespace PowerLoom.Api.Tests.Probes;

// DevHub's calls as PowerLoom uses them, on a free loopback port: each refuses a request without the token.
public static class FakeDevHub
{
    public const string Token = "0123456789abcdef0123456789abcdef";

    public const string DashboardUrl = "http://127.0.0.1:18888/login?t=dashboard-token";

    public const string NoDashboard = "aspire ps shows no dashboard for nope. Stop the stack and start it again.";

    public const string Head = "0123456789abcdef0123456789abcdef01234567";

    public static async Task<WebApplication> StartAsync()
    {
        var builder = WebApplication.CreateSlimBuilder();

        builder.WebHost.UseUrls("http://127.0.0.1:0");

        var app = builder.Build();

        app.Use((context, next) => HasToken(context) ? next(context) : Refuse(context));
        app.MapGet("/stacks", () => new[] { new { project = "pvs", phase = "ready", owner = (string?)null, expiresAt = "2026-12-06T15:40:00Z" } });
        app.MapGet("/stack/dashboard", (string project) => project == "pvs" ? Results.Ok(new { url = DashboardUrl }) : Results.Problem(NoDashboard, statusCode: 409));
        app.MapGet("/repos/branch", (string repo, string branch) => branch == "main" ? Results.Ok(new { repo, branch, head = Head }) : Results.NotFound());

        await app.StartAsync();

        return app;
    }

    private static bool HasToken(HttpContext context) => context.Request.Headers.Authorization == $"Bearer {Token}";

    private static Task Refuse(HttpContext context)
    {
        context.Response.StatusCode = StatusCodes.Status401Unauthorized;

        return Task.CompletedTask;
    }
}
