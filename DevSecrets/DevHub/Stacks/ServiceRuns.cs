using DevSecrets.DevHub.AppHosts;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Stacks;

// The work of one service operation on a running stack. Each answers why it failed, or null; a failure leaves the other
// services running.
public sealed class ServiceRuns(ResourceStarter starter, RepoRoots roots, StackLauncher launcher)
{
    public async Task<string?> StartAsync(ServiceTarget target, CancellationToken cancellationToken)
    {
        var (stack, manifest, desired, service) = target;
        var requested = desired.Requested.Union([service]).ToArray();
        var next = desired with { Requested = requested, Resources = desired.Resources.Union(StackPlanner.Closure(manifest, [service])).ToArray() };
        var resolved = await roots.ResolveAsync(stack, manifest, next, [], cancellationToken);

        if (!resolved.IsSuccess)
            return resolved.Error;

        // A repo the stack's branch had not reached yet moves to its worktree: the AppHost reads that only as it starts.
        if (!SameRepos(desired.Repos, resolved.Value!.Repos))
            return await RelaunchAsync(stack, manifest, resolved.Value!, cancellationToken);

        return await AddAsync(stack, manifest, resolved.Value!, StackPlanner.Closure(manifest, [service]), cancellationToken);
    }

    public async Task<string?> RestartAsync(ServiceTarget target, CancellationToken cancellationToken)
    {
        var (stack, manifest, _, service) = target;
        var unstable = await starter.WaitStableAsync(stack, service, cancellationToken);

        if (unstable is not null)
            return unstable;

        var current = await starter.FindAsync(stack, service, cancellationToken);

        if (current is null || !ResourceStates.IsRunning(current))
            return await StartAsync(target, cancellationToken);

        return await starter.CommandAsync(stack, service, "restart", cancellationToken)
            ?? await starter.WaitReadyAsync(stack, manifest, [service], cancellationToken);
    }

    // The service leaves what the stack should run, so a restart leaves it out.
    public async Task<string?> StopAsync(ServiceTarget target, CancellationToken cancellationToken)
    {
        var (stack, _, desired, service) = target;

        stack.Tracker.AppendOutput($"Stopping {service}");

        var failure = await starter.WaitStableAsync(stack, service, cancellationToken) ?? await StopWhenStartedAsync(stack, service, cancellationToken);

        if (failure is not null)
            return failure;

        stack.Desired.Save(desired with
        {
            Requested = desired.Requested.Where(name => name != service).ToArray(),
            Resources = desired.Resources.Where(name => name != service).ToArray()
        });
        stack.Tracker.AppendOutput($"Stopped {service}");

        return null;
    }

    // The AppHost restarts only this service, and only when it runs; a stopped one takes the target on its next start.
    public async Task<string?> SwitchAsync(ServiceTarget target, string dependency, string value, CancellationToken cancellationToken)
    {
        var (stack, manifest, desired, service) = target;
        var unstable = await starter.WaitStableAsync(stack, service, cancellationToken);

        if (unstable is not null)
            return unstable;

        var current = await starter.FindAsync(stack, service, cancellationToken);
        var failure = await starter.SwitchAsync(stack, service, dependency, value, cancellationToken);

        if (failure is not null)
            return failure;

        stack.Desired.Save(desired with { Switches = WithChoice(desired.Switches, service, dependency, value) });
        stack.Tracker.AppendOutput($"{service}: {dependency} -> {value}");

        if (current is null || !ResourceStates.IsRunning(current))
            return null;

        return await starter.WaitReadyAsync(stack, manifest, [service], cancellationToken);
    }

    private async Task<string?> StopWhenStartedAsync(ProjectStack stack, string service, CancellationToken cancellationToken)
    {
        var current = await starter.FindAsync(stack, service, cancellationToken);

        if (current is null || !ResourceStates.IsStarted(current) || ResourceStates.IsDead(current))
            return null;

        return await starter.CommandAsync(stack, service, "stop", cancellationToken);
    }

    private async Task<string?> RelaunchAsync(ProjectStack stack, StackManifest manifest, DesiredStack desired, CancellationToken cancellationToken)
    {
        stack.Tracker.AppendOutput("Restarting the AppHost: a repo moved to the branch's worktree.");

        var failure = await launcher.RelaunchAsync(stack, manifest, desired, cancellationToken);

        // Half a restarted stack is no stack.
        if (failure is not null)
            await launcher.RollBackAsync(stack, failure);

        return failure;
    }

    private async Task<string?> AddAsync(ProjectStack stack, StackManifest manifest, DesiredStack desired, string[] resources, CancellationToken cancellationToken)
    {
        var states = await starter.DescribeAsync(stack, cancellationToken);
        var stopped = resources.Where(name => !states.Any(state => state.Name == name && ResourceStates.IsRunning(state))).ToArray();
        var failure = await starter.BusyPortsAsync(manifest, stopped, cancellationToken);

        if (failure is not null)
            return failure;

        // Kept before the start: a strict start's identity records and a stop meanwhile both need it.
        stack.Desired.Save(desired);

        return await starter.StartAndWaitAsync(stack, manifest, resources, cancellationToken);
    }

    private static bool SameRepos(Dictionary<string, string> before, Dictionary<string, string> after) =>
        before.Count == after.Count && before.All(repo => after.GetValueOrDefault(repo.Key) == repo.Value);

    private static Dictionary<string, Dictionary<string, string>> WithChoice(
        Dictionary<string, Dictionary<string, string>> switches, string service, string dependency, string value)
    {
        var updated = new Dictionary<string, Dictionary<string, string>>(switches);
        var choices = new Dictionary<string, string>(updated.GetValueOrDefault(service) ?? []) { [dependency] = value };

        updated[service] = choices;

        return updated;
    }
}
