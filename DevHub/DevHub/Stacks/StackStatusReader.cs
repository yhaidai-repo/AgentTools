using System.Text.Json;
using DevSecrets.DevHub.AppHosts;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Stacks;

// A project's stack as GET /stack answers it, in the compact shape agents read.
public sealed class StackStatusReader(AppHostDriver driver, SourceIdentity identity)
{
    private const string WorkersSetting = "workers";

    public async Task<StackStatus> ReadAsync(ProjectStack stack, CancellationToken cancellationToken)
    {
        var operation = stack.Tracker.Current;
        var desired = stack.Desired.Load();
        var manifest = StackManifestReader.Read(stack);
        var isRunning = await driver.IsRunningAsync(stack.Key, cancellationToken);
        var services = isRunning ? await ServicesAsync(stack, manifest, desired, cancellationToken) : [];
        var buildIdentity = desired is { StrictBranch: true }
            ? await identity.UnchangedAsync(stack, manifest, desired, cancellationToken)
            : [];

        return new StackStatus(
            operation.Phase,
            isRunning,
            operation.Services,
            operation.Branch ?? desired?.Branch,
            desired is null ? null : desired.Environment ?? manifest.DefaultEnvironment,
            operation.StartedAt,
            operation.ExpiresAt,
            operation.ExitCode,
            operation.Owner,
            services,
            stack.Tracker.Output,
            buildIdentity,
            desired?.StrictBranch ?? false,
            stack.Key
        );
    }

    // The stack's resources, and any other of the manifest someone started by hand.
    private async Task<ServiceStatus[]> ServicesAsync(ProjectStack stack, StackManifest manifest, DesiredStack? desired, CancellationToken cancellationToken)
    {
        var urls = stack.Catalog.GetServices().ToDictionary(service => service.Name, service => service.LocalUrl);
        var states = await driver.DescribeAsync(stack.Key, cancellationToken);

        return states
            .Where(state => manifest.Resources.ContainsKey(state.Name) && (desired?.Resources.Contains(state.Name) == true || ResourceStates.IsStarted(state)))
            .Select(state => ToStatus(stack, state, urls.GetValueOrDefault(state.Name), manifest.Resources[state.Name], desired))
            .OrderBy(service => service.Name, StringComparer.Ordinal)
            .ToArray();
    }

    private static ServiceStatus ToStatus(ProjectStack stack, ResourceState state, string? localUrl, PlannedResource resource, DesiredStack? desired)
    {
        var workers = WorkersOf(resource, desired);
        var check = workers is null ? null : WorkerChecks.Read(stack, resource.Name);

        return new ServiceStatus(
            state.Name,
            ResourceStates.IsRunning(state),
            localUrl ?? state.Urls.FirstOrDefault(),
            null,
            null,
            workers,
            state.State,
            state.Health,
            state.Targets,
            check?.WorkersSeen,
            workers is null ? null : WorkerChecks.SummaryOf(resource, check)
        );
    }

    private static string[]? WorkersOf(PlannedResource resource, DesiredStack? desired)
    {
        if (!resource.Configurable.Contains(WorkersSetting))
            return null;

        if (desired?.Config.TryGetValue(resource.Name, out var config) != true || !config.TryGetProperty(WorkersSetting, out var workers))
            return [];

        return workers.ValueKind == JsonValueKind.Object ? workers.EnumerateObject().Select(worker => worker.Name).Order(StringComparer.Ordinal).ToArray() : [];
    }
}
