using DevHub.AppHost.Models;

namespace DevHub.AppHost.Hosting;

// What happens, in this order, before a resource starts: the paths and the required environment are checked, the hooks
// that prepare the source run (patches, source identity), the project is built, then the hooks that need the build output
// (worker configuration, the identity check) run. The order is the old runner's: patch, build, start.
internal static class StartPlan
{
    public static IReadOnlyList<StartStep> For(ResourceManifest resource)
    {
        var steps = new List<StartStep> { new(StartStepKind.CheckPaths) };

        if (resource.RequiresEnv.Count > 0)
        {
            steps.Add(new StartStep(StartStepKind.RequireEnvironment));
        }

        steps.AddRange(resource.Hooks.BeforeBuild.Select(hook => new StartStep(StartStepKind.Hook, hook)));

        if (resource.Build && resource.Type == ResourceType.Dotnet)
        {
            steps.Add(new StartStep(StartStepKind.Build));
        }

        steps.AddRange(resource.Hooks.BeforeStart.Select(hook => new StartStep(StartStepKind.Hook, hook)));

        return steps;
    }
}
