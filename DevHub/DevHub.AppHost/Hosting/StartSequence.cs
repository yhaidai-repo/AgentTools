using DevHub.AppHost.Hooks;
using DevHub.AppHost.Models;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace DevHub.AppHost.Hosting;

// Runs a resource's StartPlan in one handler of "before the resource starts", so the steps never overtake each other.
internal static class StartSequence
{
    public static void WithStartSequence<T>(this IResourceBuilder<T> resource, ResourceContext context)
        where T : IResource
    {
        var plan = StartPlan.For(context.Resource);

        context.Builder.Eventing.Subscribe<BeforeResourceStartedEvent>(
            resource.Resource,
            (started, token) =>
            {
                var log = started.Services.GetRequiredService<ResourceLoggerService>().GetLogger(context.Name);

                context.Host.HookEnvironment.Clear(context.Name);

                return RunAsync(plan, step => ExecuteAsync(context, step, log, token));
            });
    }

    public static async Task RunAsync(IReadOnlyList<StartStep> plan, Func<StartStep, Task> execute)
    {
        foreach (var step in plan)
        {
            await execute(step);
        }
    }

    private static Task ExecuteAsync(ResourceContext context, StartStep step, ILogger log, CancellationToken cancellationToken) =>
        step.Kind switch
        {
            StartStepKind.CheckPaths => Task.Run(() => PathChecks.Verify(context), cancellationToken),
            StartStepKind.RequireEnvironment => Task.Run(() => RequiredEnvironment.Assert(context.Name, context.Resource.RequiresEnv), cancellationToken),
            StartStepKind.Build => DotnetBuildStep.BuildAsync(context.ResourcePath, log, cancellationToken),
            _ => RunHookAsync(context, step.Hook!, log, cancellationToken),
        };

    private static Task RunHookAsync(ResourceContext context, HookReference hook, ILogger log, CancellationToken cancellationToken)
    {
        log.LogInformation("Hook {Hook}", hook.Name);

        return HookRunner.RunAsync(context, hook, log, cancellationToken);
    }
}
