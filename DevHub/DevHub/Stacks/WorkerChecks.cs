using System.Text.Json;
using DevSecrets.DevHub.AppHosts;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Stacks;

// The worker check of a background host keeps its verdict in worker-check-<resource>.json of the stack folder. A start is
// not ready before the check has said whether the host read the worker files written for it, and a failed check fails
// the start: the AppHost has stopped the host, and DevHub stops the rest.
public sealed class WorkerChecks(ResourceWaiter waiter)
{
    private const string Prefix = "worker-check-";

    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);

    // Null while the check has written nothing, or what it wrote cannot be read (it may be writing just now).
    public static WorkerCheckRecord? Read(ProjectStack stack, string resource)
    {
        var path = Path.Combine(stack.Project.StackDir, $"{Prefix}{resource}.json");

        try
        {
            return File.Exists(path) ? JsonSerializer.Deserialize<WorkerCheckRecord>(File.ReadAllText(path), Options) : null;
        }
        catch (Exception e) when (e is IOException or JsonException)
        {
            return null;
        }
    }

    // What stack_status says of a background host's check; null for a service that takes no workers.
    public static string? SummaryOf(PlannedResource resource, WorkerCheckRecord? record)
    {
        if (!resource.ChecksWorkers)
            return $"not checked: the manifest has no {WorkerCheckHook.Script} after-start hook";

        return record?.Summary ?? "waiting";
    }

    // Answers why the start of these resources must fail, or null.
    public async Task<string?> VerdictAsync(
        ProjectStack stack,
        StackManifest manifest,
        IReadOnlyCollection<string> resources,
        CancellationToken cancellationToken,
        TimeSpan alreadySpent = default
    )
    {
        var checkedResources = resources.Where(name => manifest.Resources[name].ChecksWorkers).ToArray();

        if (checkedResources.Length == 0)
            return null;

        await waiter.UntilAsync(stack.Key, all => IsDecided(stack, checkedResources, all), cancellationToken, alreadySpent);

        return checkedResources.Select(name => Problem(stack, name)).FirstOrDefault(problem => problem is not null);
    }

    private static bool IsDecided(ProjectStack stack, string[] resources, IReadOnlyList<ResourceState> states) =>
        resources.All(name => IsDecided(stack, name, states)) || resources.Any(name => Read(stack, name)?.IsFailed == true);

    private static bool IsDecided(ProjectStack stack, string resource, IReadOnlyList<ResourceState> states) =>
        Read(stack, resource)?.HasVerdict == true || states.Any(state => state.Name == resource && ResourceStates.IsDead(state));

    private static string? Problem(ProjectStack stack, string resource)
    {
        var record = Read(stack, resource);

        if (record?.IsFailed == true)
            return $"The worker check of {resource} failed, so it and the stack were stopped: {record.Reason}";

        if (record?.HasVerdict == true)
            return null;

        return $"The worker check of {resource} did not report ({record?.Status ?? "nothing written"}): without it the workers the host runs are unknown.";
    }
}
