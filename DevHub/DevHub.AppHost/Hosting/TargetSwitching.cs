using DevHub.AppHost.Models;
using Microsoft.Extensions.DependencyInjection;

namespace DevHub.AppHost.Hosting;

// A dependency with several options (local, dev ...) gets a "switch-<dependency>" command that
// changes the environment of this resource only and restarts it if it is running.
// The choice lives in AppHost memory: a restarted AppHost goes back to the manifest default (see TargetChoices).
internal static class TargetSwitching
{
    private const string TargetPropertyPrefix = "target.";
    private const string ValueArgument = "value";

    public static IResourceBuilder<T> WithTargets<T>(this IResourceBuilder<T> resource, ResourceContext context)
        where T : IResourceWithEnvironment
    {
        var choices = new TargetChoices(context.Resource.Targets);

        foreach (var (dependency, target) in context.Resource.Targets)
        {
            resource.WithTargetEnvironment(context, dependency, target, choices);
            resource.WithSwitchCommand(dependency, target, choices);
        }

        if (context.Resource.Targets.Count > 0)
        {
            resource.PublishTargetsBeforeEachStart(choices);
        }

        return resource;
    }

    private static bool IsStarted(IServiceProvider services, string resourceName) =>
        services.GetRequiredService<ResourceNotificationService>().TryGetCurrentState(resourceName, out var state)
        && TargetChoices.IsStarted(state.Snapshot.State?.Text);

    private static void WithTargetEnvironment<T>(
        this IResourceBuilder<T> resource, ResourceContext context, string dependency, TargetManifest target, TargetChoices choices)
        where T : IResourceWithEnvironment
    {
        resource.WithEnvironment(environment =>
        {
            foreach (var (name, raw) in target.Common)
            {
                environment.EnvironmentVariables[name] = context.Values.Resolve(raw);
            }

            var option = choices.Effective(dependency, called => IsStarted(environment.ExecutionContext.Services, called));

            foreach (var (name, raw) in target.Options[option])
            {
                environment.EnvironmentVariables[name] = context.Values.Resolve(raw);
            }
        });
    }

    private static void WithSwitchCommand<T>(
        this IResourceBuilder<T> resource, string dependency, TargetManifest target, TargetChoices choices)
        where T : IResourceWithEnvironment
    {
        if (target.Options.Count < 2)
        {
            return;
        }

#pragma warning disable ASPIREINTERACTION001 // command arguments are evaluation-only in 13.5
        resource.WithCommand(
            name: $"switch-{dependency}",
            displayName: $"Switch {dependency}",
            executeCommand: command => SwitchAsync(command, resource.Resource, dependency, target, choices),
            commandOptions: new CommandOptions
            {
                IconName = "ArrowSwap",
                Arguments =
                [
                    new InteractionInput
                    {
                        Name = ValueArgument,
                        Label = "Target",
                        Required = true,
                        InputType = InputType.Choice,
                        Options = target.Options.Keys.Select(option => new KeyValuePair<string, string>(option, option)).ToArray(),
                    },
                ],
            });
#pragma warning restore ASPIREINTERACTION001
    }

    private static async Task<ExecuteCommandResult> SwitchAsync(
        ExecuteCommandContext command,
        IResource resource,
        string dependency,
        TargetManifest target,
        TargetChoices choices)
    {
        var option = command.Arguments.GetString(ValueArgument);

        if (option is null || !target.Options.ContainsKey(option))
        {
            return CommandResults.Failure($"'{option}' is not one of: {string.Join(", ", target.Options.Keys)}.");
        }

        choices.Choose(dependency, option);

        await PublishTargets(command.Services, resource, choices);

        return await RestartIfRunning(command.Services, resource, $"{dependency} -> {option}", command.CancellationToken);
    }

    private static void PublishTargetsBeforeEachStart<T>(this IResourceBuilder<T> resource, TargetChoices choices)
        where T : IResourceWithEnvironment
    {
        // Properties are rebuilt when a resource starts, so they are written again each time.
        resource.ApplicationBuilder.Eventing.Subscribe<BeforeResourceStartedEvent>(
            resource.Resource,
            (started, _) => PublishTargets(started.Services, resource.Resource, choices));
    }

    private static async Task PublishTargets(IServiceProvider services, IResource resource, TargetChoices choices)
    {
        var notifications = services.GetRequiredService<ResourceNotificationService>();

        await notifications.PublishUpdateAsync(resource, state =>
        {
            var others = state.Properties.Where(property => !property.Name.StartsWith(TargetPropertyPrefix, StringComparison.Ordinal));
            var targets = choices.EffectiveAll(name => IsStarted(services, name)).Select(pair => new ResourcePropertySnapshot($"{TargetPropertyPrefix}{pair.Key}", pair.Value));

            return state with { Properties = [.. others, .. targets] };
        });
    }

    // The built-in restart fails on a resource that is not running; a stopped one takes the new value on its next start.
    private static async Task<ExecuteCommandResult> RestartIfRunning(
        IServiceProvider services, IResource resource, string message, CancellationToken cancellationToken)
    {
        var notifications = services.GetRequiredService<ResourceNotificationService>();

        if (!notifications.TryGetCurrentState(resource.Name, out var state) || state.Snapshot.State?.Text != KnownResourceStates.Running)
        {
            return CommandResults.Success($"{message} (not running, applies on next start)");
        }

        var commands = services.GetRequiredService<ResourceCommandService>();
        var restart = await commands.ExecuteCommandAsync(resource, KnownResourceCommands.RestartCommand, cancellationToken);

        return restart.Success ? CommandResults.Success(message) : CommandResults.Failure(restart.Message);
    }
}
