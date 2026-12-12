using DevHub.AppHost.Hosting;
using DevHub.AppHost.Models;
using Microsoft.Extensions.Logging;

namespace DevHub.AppHost.Hooks;

// Runs the hooks a resource names for after it is ready. They read the resource's console in the file DEVHUB_RESOURCE_LOG
// names. A hook that fails (or runs out of time) stops the resource: what it checks, such as the workers a host runs on
// a shared database, no longer holds.
internal static class AfterStartHooks
{
    public static async Task RunAsync(
        ResourceContext context,
        IEnumerable<HookReference> hooks,
        ILogger log,
        IAsyncEnumerable<IReadOnlyList<LogLine>> console,
        string consoleFile,
        Func<Task> stopResource,
        CancellationToken cancellationToken)
    {
        await using var mirror = ResourceLogMirror.Start(console, consoleFile);

        try
        {
            await RunInOrderAsync(context, hooks, log, consoleFile, cancellationToken);
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested)
        {
            log.LogError("An after-start hook of {Resource} failed, so it is stopped: {Message}", context.Name, exception.Message);
            await StopAsync(stopResource, log);
        }
    }

    private static async Task RunInOrderAsync(ResourceContext context, IEnumerable<HookReference> hooks, ILogger log, string consoleFile, CancellationToken cancellationToken)
    {
        foreach (var hook in hooks)
        {
            log.LogInformation("Hook {Hook}", hook.Name);

            await HookRunner.RunAsync(context, hook, log, cancellationToken, consoleFile);
        }
    }

    private static async Task StopAsync(Func<Task> stopResource, ILogger log)
    {
        try
        {
            await stopResource();
        }
        catch (Exception exception)
        {
            log.LogError("The resource could not be stopped: {Message}", exception.Message);
        }
    }
}
