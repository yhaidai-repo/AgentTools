using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Microsoft.Extensions.Options;
using PowerLoom.SqlIntegration.Features.LocalSql.Models;

namespace PowerLoom.SqlIntegration.Features.LocalSql;

// The containers PowerLoom started, as the sandbox service vouches for them (GET /sql-local/hosts): running containers under
// the name their label derives, never a stopped one or a name Docker's DNS wouldn't answer. A host counts only when the
// service names it: not configured, down, an error or an unreadable answer all mean none, never a guess. The hook is
// synchronous (the host check runs inside plain validation), so the call uses HttpClient.Send, which needs no
// sync-over-async. The answer is kept for a few seconds so a burst of checks makes one call.
public sealed class SandboxProvisionedSqlHosts(IHttpClientFactory clients, IOptions<SandboxServiceOptions> options, TimeProvider clock, ILogger<SandboxProvisionedSqlHosts> logger) : IProvisionedSqlHosts
{
    public const string HttpClientName = "sandbox";
    private static readonly TimeSpan CallTimeout = TimeSpan.FromSeconds(5);
    private static readonly TimeSpan CacheWindow = TimeSpan.FromSeconds(10);
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly object gate = new();
    private HashSet<string> cachedHosts = [];
    private DateTimeOffset cachedUntil = DateTimeOffset.MinValue;

    public bool Contains(string host)
    {
        if (!options.Value.IsConfigured || !IsName(host))
            return false;

        return CurrentHosts().Contains(host.Trim());
    }

    // Names only: the service never vouches for an address, so an IP is refused even when it appears in the list.
    private static bool IsName(string host) => !string.IsNullOrWhiteSpace(host) && !IPAddress.TryParse(host.Trim().Trim('[', ']'), out _);

    private HashSet<string> CurrentHosts()
    {
        lock (gate)
        {
            if (clock.GetUtcNow() >= cachedUntil)
                Refresh();

            return cachedHosts;
        }
    }

    private void Refresh()
    {
        cachedHosts = ReadHostsOrNone();
        cachedUntil = clock.GetUtcNow() + CacheWindow;
    }

    private HashSet<string> ReadHostsOrNone()
    {
        try
        {
            return ReadHosts();
        }
        catch (Exception error) when (error is HttpRequestException or OperationCanceledException or JsonException)
        {
            logger.LogWarning("The sandbox service's list of SQL containers isn't available, so none counts as provisioned: {Error}", error.Message);

            return [];
        }
    }

    private HashSet<string> ReadHosts()
    {
        using var http = clients.CreateClient(HttpClientName);
        http.Timeout = CallTimeout;

        using var request = new HttpRequestMessage(HttpMethod.Get, $"{options.Value.Url.TrimEnd('/')}/sql-local/hosts");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", options.Value.Token);

        using var response = http.Send(request);

        response.EnsureSuccessStatusCode();

        using var body = response.Content.ReadAsStream();
        var instances = JsonSerializer.Deserialize<List<ProvisionedSqlInstance?>>(body, Json) ?? [];

        return instances.Select(instance => instance?.Host?.Trim()).OfType<string>().Where(host => host.Length > 0).ToHashSet(StringComparer.OrdinalIgnoreCase);
    }
}
