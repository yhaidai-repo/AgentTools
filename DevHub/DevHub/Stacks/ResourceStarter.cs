using DevSecrets.DevHub.AppHosts;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Stacks;

// Resource steps on a running AppHost. Each answers why it failed, or null.
public sealed class ResourceStarter(AppHostDriver driver, ResourceWaiter waiter, LogRedactor redactor, WorkerChecks workerChecks)
{
    private const int FailureLogLines = 30;

    public async Task<string?> BusyPortsAsync(StackManifest manifest, IReadOnlyCollection<string> resources, CancellationToken cancellationToken)
    {
        var wanted = resources.SelectMany(name => manifest.Resources[name].Ports).ToArray();
        var busy = await waiter.BusyPortsAsync(wanted, cancellationToken);

        if (busy.Length == 0)
            return null;

        var owners = resources.Where(name => manifest.Resources[name].Ports.Intersect(busy).Any());

        return $"Port already in use for: {string.Join(", ", owners)} (port {string.Join(", ", busy)}). Stop what runs there first.";
    }

    public Task<IReadOnlyList<ResourceState>> DescribeAsync(ProjectStack stack, CancellationToken cancellationToken) =>
        driver.DescribeAsync(stack.Key, cancellationToken);

    public async Task<ResourceState?> FindAsync(ProjectStack stack, string resource, CancellationToken cancellationToken) =>
        (await DescribeAsync(stack, cancellationToken)).FirstOrDefault(state => state.Name == resource);

    // A command sent while a resource starts or stops reports success but applies only later.
    public async Task<string?> WaitStableAsync(ProjectStack stack, string resource, CancellationToken cancellationToken)
    {
        var states = await waiter.UntilAsync(stack.Key, all => all.Any(state => state.Name == resource && ResourceStates.IsStable(state)), cancellationToken);
        var current = states.FirstOrDefault(state => state.Name == resource);

        if (current is null)
            return $"{resource} is not in the AppHost.";

        return ResourceStates.IsStable(current) ? null : $"{resource} is still {current.State}; try again when it has settled.";
    }

    public async Task<string?> CommandAsync(ProjectStack stack, string resource, string command, CancellationToken cancellationToken, params string[] arguments)
    {
        var result = await driver.CommandAsync(stack.Key, resource, command, cancellationToken, arguments);

        if (result.Succeeded)
            return null;

        return $"{command} of {resource} failed: {string.Join(' ', CliRedactor.Tail(result))}";
    }

    public Task<string?> SwitchAsync(ProjectStack stack, string resource, string dependency, string target, CancellationToken cancellationToken) =>
        CommandAsync(stack, resource, $"switch-{dependency}", cancellationToken, "--value", target);

    // Every kept choice, also of a service that is not started yet: it takes the choice on its next start.
    public Task<string?> RestoreSwitchesAsync(ProjectStack stack, StackManifest manifest, DesiredStack desired, CancellationToken cancellationToken)
    {
        var choices = desired.Switches
            .Where(resource => manifest.Resources.ContainsKey(resource.Key))
            .SelectMany(resource => resource.Value.Select(choice => (Resource: resource.Key, Dependency: choice.Key, Target: choice.Value)));

        return FirstFailureAsync(choices, choice => SwitchAsync(stack, choice.Resource, choice.Dependency, choice.Target, cancellationToken));
    }

    // Starts them in the order given (dependencies first) and waits until all are ready.
    public async Task<string?> StartAndWaitAsync(
        ProjectStack stack,
        StackManifest manifest,
        IReadOnlyCollection<string> resources,
        CancellationToken cancellationToken,
        TimeSpan alreadySpent = default
    )
    {
        return await FirstFailureAsync(resources, resource => StartOneAsync(stack, resource, cancellationToken))
            ?? await WaitReadyAsync(stack, manifest, resources, cancellationToken, alreadySpent);
    }

    public async Task<string?> WaitReadyAsync(
        ProjectStack stack,
        StackManifest manifest,
        IReadOnlyCollection<string> resources,
        CancellationToken cancellationToken,
        TimeSpan alreadySpent = default
    )
    {
        var states = await waiter.UntilAsync(
            stack.Key,
            all => AllReady(manifest, resources, all) || all.Any(state => resources.Contains(state.Name) && ResourceStates.IsDead(state)),
            cancellationToken,
            alreadySpent);
        var notReady = resources.Where(name => !IsReady(manifest, name, states)).ToArray();

        if (notReady.Length == 0)
            return await workerChecks.VerdictAsync(stack, manifest, resources, cancellationToken, alreadySpent);

        foreach (var name in notReady)
            await AppendLogAsync(stack, name, cancellationToken);

        return $"Not ready: {string.Join(", ", notReady.Select(name => Describe(name, states)))}.";
    }

    // The steps one after another until one answers why it failed.
    private static async Task<string?> FirstFailureAsync<T>(IEnumerable<T> items, Func<T, Task<string?>> step)
    {
        using var pending = items.ToList().AsEnumerable().GetEnumerator();
        string? failure = null;

        while (failure is null && pending.MoveNext())
            failure = await step(pending.Current);

        return failure;
    }

    private static bool AllReady(StackManifest manifest, IEnumerable<string> resources, IReadOnlyList<ResourceState> states) =>
        resources.All(name => IsReady(manifest, name, states));

    private static bool IsReady(StackManifest manifest, string name, IReadOnlyList<ResourceState> states) =>
        states.Any(state => state.Name == name && ResourceStates.IsReady(state, manifest.Resources[name].HasHealth));

    private static string Describe(string name, IReadOnlyList<ResourceState> states)
    {
        var state = states.FirstOrDefault(candidate => candidate.Name == name);

        return state is null ? name : $"{name} ({state.State}{(state.Health is null ? "" : $", {state.Health}")})";
    }

    // Starting a resource may already have started what it depends on.
    private async Task<string?> StartOneAsync(ProjectStack stack, string resource, CancellationToken cancellationToken)
    {
        var current = await FindAsync(stack, resource, cancellationToken);

        if (current is not null && ResourceStates.IsStarted(current) && !ResourceStates.IsDead(current))
            return null;

        stack.Tracker.AppendOutput($"Starting {resource}");

        return await CommandAsync(stack, resource, "start", cancellationToken);
    }

    private async Task AppendLogAsync(ProjectStack stack, string resource, CancellationToken cancellationToken)
    {
        var lines = await driver.LogsAsync(stack.Key, resource, FailureLogLines, cancellationToken);

        stack.Tracker.AppendOutput($"--- {resource}, last lines of its log:");

        foreach (var line in redactor.Clean(lines.Select(line => line.Text)))
            stack.Tracker.AppendOutput($"  {line}");
    }
}
