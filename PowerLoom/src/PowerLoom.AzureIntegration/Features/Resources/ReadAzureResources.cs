using System.Text.RegularExpressions;
using PowerLoom.AzureIntegration.Features.LocalMongo;
using PowerLoom.AzureIntegration.Features.Resources.Models;
using PowerLoom.AzureIntegration.Settings;
using PowerLoom.Contracts;

namespace PowerLoom.AzureIntegration.Features.Resources;

// Configuration → Integrations → Azure: each kind's switch, the default subscription, the Cosmos / Mongo accounts and the Service Bus
// namespaces. A resource is added once and then only switched or removed; a Service Bus secret is never read back by the page.
public sealed partial class ReadAzureResources(ReadAzureSettingsStore store, LocalMongoSettingsStore localMongoStore)
{
    // A subscription id or display name, as the Azure MCP server takes it.
    private const int MaxSubscriptionLength = 120;

    public async Task<Outcome<bool>> SetKindEnabledAsync(string vault, string kind, bool enabled, CancellationToken cancellation)
    {
        if (!AzureResourceKinds.IsKnown(kind))
            return Outcome<bool>.Failure(UnknownKind(kind));

        var settings = await store.ReadAsync(vault, cancellation);

        settings.EnabledKinds[kind] = enabled;
        await store.SaveAsync(vault, settings, cancellation);

        return Outcome<bool>.Success(enabled);
    }

    public async Task<Outcome<string>> SetSubscriptionAsync(string vault, string subscription, CancellationToken cancellation)
    {
        var trimmed = subscription.Trim();

        if (trimmed.Length > MaxSubscriptionLength)
            return Outcome<string>.Failure(Problem.Invalid($"A subscription is its id or name, at most {MaxSubscriptionLength} characters."));

        var settings = await store.ReadAsync(vault, cancellation);

        settings.Subscription = trimmed;
        await store.SaveAsync(vault, settings, cancellation);

        return Outcome<string>.Success(trimmed);
    }

    public async Task<Outcome<AzureResourceSettings>> AddAsync(string vault, string name, string kind, string target, string secret, CancellationToken cancellation)
    {
        var settings = await store.ReadAsync(vault, cancellation);
        var problem = ProblemOf(settings, name.Trim(), kind.Trim());

        if (problem is not null)
            return Outcome<AzureResourceSettings>.Failure(problem);

        var resolved = AzureTargets.Resolve(kind.Trim(), target.Trim(), secret.Trim());

        if (!resolved.Ok)
            return Outcome<AzureResourceSettings>.Failure(resolved.Problem);

        var clash = await ClashWithLocalMongoAsync(vault, name.Trim(), kind.Trim(), resolved.Value.Target, cancellation);

        if (clash is not null)
            return Outcome<AzureResourceSettings>.Failure(clash);

        var resource = NewResource(name.Trim(), kind.Trim(), resolved.Value);

        settings.Resources.Add(resource);
        await store.SaveAsync(vault, settings, cancellation);

        return Outcome<AzureResourceSettings>.Success(resource);
    }

    public async Task<Outcome<AzureResourceSettings>> SetResourceEnabledAsync(string vault, string name, bool enabled, CancellationToken cancellation)
    {
        var settings = await store.ReadAsync(vault, cancellation);
        var resource = settings.Find(name);

        if (resource is null)
            return Outcome<AzureResourceSettings>.Failure(NotFound(name));

        resource.Enabled = enabled;
        await store.SaveAsync(vault, settings, cancellation);

        return Outcome<AzureResourceSettings>.Success(resource);
    }

    public async Task RemoveAsync(string vault, string name, CancellationToken cancellation)
    {
        var settings = await store.ReadAsync(vault, cancellation);
        var removed = settings.Resources.RemoveAll(resource => resource.Name.Equals(name, StringComparison.OrdinalIgnoreCase));

        if (removed > 0)
            await store.SaveAsync(vault, settings, cancellation);
    }

    // A Mongo account whose name or target a Local Mongo connection uses is refused, so a tool call can't mean either server (Local Mongo refuses the other way round).
    private async Task<Problem?> ClashWithLocalMongoAsync(string vault, string name, string kind, string target, CancellationToken cancellation)
    {
        if (kind != AzureResourceKinds.Mongo)
            return null;

        var local = await localMongoStore.ReadAsync(vault, cancellation);
        var used = local.Find(name)?.Name ?? local.Find(target)?.Name;

        return used is null ? null : Problem.Conflict($"{used} is a Local Mongo connection of this vault: use another name, so a tool call can't mean either server.");
    }

    private static Problem? ProblemOf(ReadAzureSettings settings, string name, string kind)
    {
        if (!ResourceName().IsMatch(name))
            return Problem.Invalid("A resource name is 1–40 letters, digits, '_' or '-'; agents pick the resource by it.");

        if (settings.Find(name) is not null)
            return Problem.Conflict($"{name} is a resource of this vault already: remove it first to replace it.");

        return AzureResourceKinds.IsKnown(kind) ? null : UnknownKind(kind);
    }

    private static AzureResourceSettings NewResource(string name, string kind, AzureResourceTarget resolved)
    {
        return new AzureResourceSettings { Name = name, Kind = kind, Target = resolved.Target, Secret = resolved.Secret, Display = resolved.Display, Enabled = true };
    }

    private static Problem UnknownKind(string kind) => Problem.Invalid($"Unknown kind {kind}; one of {string.Join(", ", AzureResourceKinds.All)}.");

    private static Problem NotFound(string name) => Problem.NotFound($"{name} isn't a resource of this vault.");

    [GeneratedRegex(@"^[A-Za-z0-9_-]{1,40}$")]
    private static partial Regex ResourceName();
}
