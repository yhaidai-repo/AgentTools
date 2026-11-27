using System.Collections.Concurrent;
using DevHub.AppHost.Manifest;
using DevHub.AppHost.Models;

namespace DevHub.AppHost.Hosting;

// Which option of each target one resource uses. A switch command sets an explicit choice that stays until the AppHost
// restarts. Without one, an "auto" default follows what runs: the local option while the called resource is started in
// this AppHost (starting, waiting or running), the other one (the run's environment) when it is not. Any other default
// is a fixed option.
internal sealed class TargetChoices(IReadOnlyDictionary<string, TargetManifest> targets)
{
    private static readonly HashSet<string> StartedStates = [KnownResourceStates.Starting, KnownResourceStates.Waiting, KnownResourceStates.Running];

    private readonly ConcurrentDictionary<string, string> explicitChoices = [];

    // Starting and waiting count: "started in this AppHost" is what routes a call to the local instance, so resources that
    // start together (a portal and the service it calls) find each other before either is healthy.
    public static bool IsStarted(string? state) => state is not null && StartedStates.Contains(state);

    public void Choose(string dependency, string option) => explicitChoices[dependency] = option;

    public string Effective(string dependency, Func<string, bool> isStarted) =>
        Resolve(targets[dependency], explicitChoices.GetValueOrDefault(dependency), isStarted(dependency));

    public IReadOnlyDictionary<string, string> EffectiveAll(Func<string, bool> isStarted) =>
        targets.Keys.ToDictionary(dependency => dependency, dependency => Effective(dependency, isStarted));

    public static string Resolve(TargetManifest target, string? chosen, bool calledResourceStarted)
    {
        if (chosen is not null)
        {
            return chosen;
        }

        if (target.Default == TargetManifest.AutoDefault)
        {
            return calledResourceStarted ? ConfigMapping.LocalEnvironment : OtherThanLocal(target);
        }

        return target.Default ?? (target.Options.ContainsKey(ConfigMapping.LocalEnvironment) ? ConfigMapping.LocalEnvironment : target.Options.Keys.First());
    }

    private static string OtherThanLocal(TargetManifest target) =>
        target.Options.Keys.FirstOrDefault(option => option != ConfigMapping.LocalEnvironment) ?? ConfigMapping.LocalEnvironment;
}
