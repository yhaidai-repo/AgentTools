using DevHub.AppHost.Hosting;
using DevHub.AppHost.Models;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace DevHub.AppHost.Hooks;

// Runs the hooks a resource names for after it started and after it stopped (the ones before it starts are part of
// StartPlan). Hook output appears in the resource's own log.
internal static class ResourceHookWiring
{
    public static void WithManifestHooks<T>(this IResourceBuilder<T> resource, ResourceContext context)
        where T : IResource
    {
        var hooks = context.Resource.Hooks;
        var events = context.Builder.Eventing;

        if (hooks.AfterStart.Count > 0)
        {
            events.Subscribe<ResourceReadyEvent>(resource.Resource, (ready, token) => RunAll(context, hooks.AfterStart, ready.Services, token));
        }

        if (hooks.AfterStop.Count > 0)
        {
            events.Subscribe<ResourceStoppedEvent>(resource.Resource, (stopped, token) => RunAll(context, hooks.AfterStop, stopped.Services, token));
        }
    }

    private static async Task RunAll(ResourceContext context, IEnumerable<HookReference> hooks, IServiceProvider services, CancellationToken cancellationToken)
    {
        var log = services.GetRequiredService<ResourceLoggerService>().GetLogger(context.Name);

        foreach (var hook in hooks)
        {
            log.LogInformation("Hook {Hook}", hook.Name);

            await HookRunner.RunAsync(context, hook, log, cancellationToken);
        }
    }
}
