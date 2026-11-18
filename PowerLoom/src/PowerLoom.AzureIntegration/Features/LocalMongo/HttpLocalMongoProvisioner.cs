using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Options;
using PowerLoom.AzureIntegration.Features.LocalMongo.Models;
using PowerLoom.Contracts;
using PowerLoom.SqlIntegration.Features.LocalSql;

namespace PowerLoom.AzureIntegration.Features.LocalMongo;

// Calls the sandbox service's /mongo-local routes with its token, through the same named client as the host check. A first
// start pulls the image, so a provision may take minutes. The sign-in in the answer is read into the result and nowhere else:
// nothing here logs a body.
public sealed class HttpLocalMongoProvisioner(IHttpClientFactory clients, IOptions<SandboxServiceOptions> options, ILogger<HttpLocalMongoProvisioner> logger) : ILocalMongoProvisioner
{
    private static readonly TimeSpan ProvisionTimeout = TimeSpan.FromMinutes(10);
    private static readonly TimeSpan RemoveTimeout = TimeSpan.FromMinutes(2);
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<Outcome<ProvisionedMongoServer>> ProvisionAsync(string vault, string name, int? hostPort, CancellationToken cancellation)
    {
        var answered = await SendAsync(HttpMethod.Post, "/mongo-local", JsonContent.Create(new { vault, name, hostPort }, options: Json), ProvisionTimeout, cancellation);

        if (!answered.Ok)
            return Outcome<ProvisionedMongoServer>.Failure(answered.Problem);

        var connection = await ReadConnectionAsync(answered.Value, cancellation);

        answered.Value.Dispose();

        return connection;
    }

    public async Task<Outcome<bool>> RemoveAsync(string vault, string name, CancellationToken cancellation)
    {
        var path = $"/mongo-local/{Uri.EscapeDataString(vault)}/{Uri.EscapeDataString(name)}";
        var answered = await SendAsync(HttpMethod.Delete, path, null, RemoveTimeout, cancellation);

        if (!answered.Ok)
            return answered.Problem.Status == 404 ? Outcome<bool>.Success(true) : Outcome<bool>.Failure(answered.Problem);

        answered.Value.Dispose();

        return Outcome<bool>.Success(true);
    }

    private async Task<Outcome<HttpResponseMessage>> SendAsync(HttpMethod method, string path, HttpContent? body, TimeSpan timeout, CancellationToken cancellation)
    {
        if (!options.Value.IsConfigured)
            return Outcome<HttpResponseMessage>.Failure(new Problem(422, "The sandbox service isn't set (Sandbox__Url and Sandbox__Token): PowerLoom can't start or remove a Mongo server without it. Add a connection string for a server that is running already."));

        try
        {
            return await CallAsync(method, path, body, timeout, cancellation);
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException)
        {
            logger.LogWarning("The sandbox service's {Method} {Path} didn't answer: {Error}", method, path, error.Message);

            return Outcome<HttpResponseMessage>.Failure(new Problem(502, "The sandbox service doesn't answer."));
        }
    }

    private async Task<Outcome<HttpResponseMessage>> CallAsync(HttpMethod method, string path, HttpContent? body, TimeSpan timeout, CancellationToken cancellation)
    {
        using var http = clients.CreateClient(SandboxProvisionedSqlHosts.HttpClientName);
        http.Timeout = timeout;

        using var request = new HttpRequestMessage(method, $"{options.Value.Url.TrimEnd('/')}{path}") { Content = body };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", options.Value.Token);

        var response = await http.SendAsync(request, cancellation);

        if (response.IsSuccessStatusCode)
            return Outcome<HttpResponseMessage>.Success(response);

        var problem = await ProblemOfAsync(response, cancellation);

        response.Dispose();

        return Outcome<HttpResponseMessage>.Failure(problem);
    }

    private static async Task<Outcome<ProvisionedMongoServer>> ReadConnectionAsync(HttpResponseMessage response, CancellationToken cancellation)
    {
        var connection = await response.Content.ReadFromJsonAsync<SandboxMongoConnection>(Json, cancellation);

        if (connection is null || string.IsNullOrWhiteSpace(connection.Host) || string.IsNullOrWhiteSpace(connection.User) || string.IsNullOrEmpty(connection.Password))
            return Outcome<ProvisionedMongoServer>.Failure(new Problem(502, "The sandbox service answered a Mongo provision without its sign-in."));

        return Outcome<ProvisionedMongoServer>.Success(new ProvisionedMongoServer(connection.Host, connection.Port, connection.User, connection.Password, connection.HostPort));
    }

    // The service answers {error}: its text is the reason (it never holds a password); a status the contract doesn't use is a bad gateway.
    private static async Task<Problem> ProblemOfAsync(HttpResponseMessage response, CancellationToken cancellation)
    {
        var status = response.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.NotFound or HttpStatusCode.Conflict or HttpStatusCode.UnprocessableEntity ? (int)response.StatusCode : 502;

        try
        {
            using var body = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellation), cancellationToken: cancellation);
            var message = body.RootElement.TryGetProperty("error", out var error) ? error.GetString() : null;

            return new Problem(status, message ?? $"The sandbox service answered {(int)response.StatusCode}.");
        }
        catch (JsonException)
        {
            return new Problem(status, $"The sandbox service answered {(int)response.StatusCode}.");
        }
    }
}
