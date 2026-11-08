using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Options;
using PowerLoom.SqlIntegration.Features.LocalSql.Models;

namespace PowerLoom.SqlIntegration.Features.LocalSql.Cleaners;

// Calls the sandbox service's /sql-local routes with its token, through the same named client as the host check.
public sealed class HttpSandboxSqlBackups(IHttpClientFactory clients, IOptions<SandboxServiceOptions> options, ILogger<HttpSandboxSqlBackups> logger) : ISandboxSqlBackups
{
    private static readonly TimeSpan CallTimeout = TimeSpan.FromSeconds(30);
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public bool IsConfigured => options.Value.IsConfigured;

    public Task<IReadOnlyList<SandboxSqlInstance?>?> ListInstancesAsync(string vault, CancellationToken cancellation) =>
        GetAsync<IReadOnlyList<SandboxSqlInstance?>>($"/sql-local?vault={Uri.EscapeDataString(vault)}", cancellation);

    public Task<IReadOnlyList<SandboxSqlBackup?>?> ListBackupsAsync(string vault, string instance, CancellationToken cancellation) =>
        GetAsync<IReadOnlyList<SandboxSqlBackup?>>($"/sql-local/{Uri.EscapeDataString(vault)}/{Uri.EscapeDataString(instance)}/backups", cancellation);

    public async Task<bool> DeleteBackupAsync(string vault, string instance, string id, CancellationToken cancellation)
    {
        var path = $"/sql-local/{Uri.EscapeDataString(vault)}/{Uri.EscapeDataString(instance)}/backups/{Uri.EscapeDataString(id)}";

        try
        {
            return await SendAsync(HttpMethod.Delete, path, response => Task.FromResult(response.IsSuccessStatusCode), cancellation);
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException)
        {
            logger.LogWarning("The sandbox service's DELETE {Path} didn't answer: {Error}", path, error.Message);

            return false;
        }
    }

    private async Task<T?> GetAsync<T>(string path, CancellationToken cancellation)
        where T : class
    {
        try
        {
            return await SendAsync(HttpMethod.Get, path, response => ReadAsync<T>(response, cancellation), cancellation);
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or JsonException)
        {
            logger.LogWarning("The sandbox service's GET {Path} didn't answer: {Error}", path, error.Message);

            return null;
        }
    }

    private static Task<T?> ReadAsync<T>(HttpResponseMessage response, CancellationToken cancellation)
        where T : class
    {
        response.EnsureSuccessStatusCode();

        return response.Content.ReadFromJsonAsync<T>(Json, cancellation);
    }

    private async Task<T> SendAsync<T>(HttpMethod method, string path, Func<HttpResponseMessage, Task<T>> read, CancellationToken cancellation)
    {
        using var http = clients.CreateClient(SandboxProvisionedSqlHosts.HttpClientName);
        http.Timeout = CallTimeout;

        using var request = new HttpRequestMessage(method, $"{options.Value.Url.TrimEnd('/')}{path}");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", options.Value.Token);

        using var response = await http.SendAsync(request, cancellation);

        return await read(response);
    }
}
