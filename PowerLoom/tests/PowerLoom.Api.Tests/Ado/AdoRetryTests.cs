using System.Net;
using System.Net.Http.Headers;
using System.Text;
using PowerLoom.AdoIntegration.Client;
using PowerLoom.AdoIntegration.Client.Models;

namespace PowerLoom.Api.Tests.Ado;

public sealed class AdoRetryTests
{
    private const int Attempts = 4;

    private static readonly AdoConnection Connection = new("https://dev.azure.com/org/", "Proj", "Team A", "secret");
    private static readonly TimeSpan FirstWait = TimeSpan.FromSeconds(2);

    [Fact]
    public async Task A_transient_status_is_retried_and_the_next_good_answer_is_used()
    {
        var script = new Script(Status(HttpStatusCode.BadGateway), Status(HttpStatusCode.ServiceUnavailable), Json("""{"workItems":[{"id":7}]}"""));
        var client = ClientOf(script, out var waits);

        var ids = await client.QueryIdsAsync("SELECT 1", CancellationToken.None);

        Assert.Equal([7], ids);
        Assert.Equal(3, script.Requests);
        Assert.Equal([FirstWait, FirstWait * 2], waits);
    }

    [Theory]
    [InlineData(HttpStatusCode.TooManyRequests)]
    [InlineData(HttpStatusCode.BadGateway)]
    [InlineData(HttpStatusCode.ServiceUnavailable)]
    [InlineData(HttpStatusCode.GatewayTimeout)]
    public async Task Each_transient_status_gets_another_try(HttpStatusCode status)
    {
        var script = new Script(Status(status), Json("""{"workItems":[]}"""));

        await ClientOf(script, out _).QueryIdsAsync("SELECT 1", CancellationToken.None);

        Assert.Equal(2, script.Requests);
    }

    [Fact]
    public async Task A_dropped_connection_and_a_timeout_are_retried()
    {
        var script = new Script(new HttpRequestException("connection reset"), new TaskCanceledException("timed out"), Json("""{"workItems":[]}"""));

        await ClientOf(script, out var waits).QueryIdsAsync("SELECT 1", CancellationToken.None);

        Assert.Equal(3, script.Requests);
        Assert.Equal(2, waits.Count);
    }

    [Fact]
    public async Task A_retry_sends_the_whole_request_again_with_its_body()
    {
        var script = new Script(Status(HttpStatusCode.ServiceUnavailable), Json("""{"workItems":[]}"""));

        await ClientOf(script, out _).QueryIdsAsync("SELECT 1", CancellationToken.None);

        Assert.Equal(["{\"query\":\"SELECT 1\"}", "{\"query\":\"SELECT 1\"}"], script.Bodies);
    }

    [Fact]
    public async Task The_servers_Retry_After_is_waited_instead_of_the_backoff_and_is_capped()
    {
        var slow = Status(HttpStatusCode.TooManyRequests);
        var longer = Status(HttpStatusCode.TooManyRequests);

        slow.Headers.RetryAfter = new RetryConditionHeaderValue(TimeSpan.FromSeconds(7));
        longer.Headers.RetryAfter = new RetryConditionHeaderValue(TimeSpan.FromHours(1));

        var script = new Script(slow, longer, Json("""{"workItems":[]}"""));

        await ClientOf(script, out var waits).QueryIdsAsync("SELECT 1", CancellationToken.None);

        Assert.Equal([TimeSpan.FromSeconds(7), AdoRetryPolicy.MaxWait], waits);
    }

    [Fact]
    public async Task Retries_used_up_end_in_an_error_naming_the_status_and_the_attempts()
    {
        var script = new Script(Enumerable.Repeat<object>(HttpStatusCode.ServiceUnavailable, Attempts).ToArray());

        var error = await Assert.ThrowsAsync<AdoRequestException>(() => ClientOf(script, out _).QueryIdsAsync("SELECT 1", CancellationToken.None));

        Assert.Equal(Attempts, script.Requests);
        Assert.Equal(503, error.Status);
        Assert.Contains($"after {Attempts} attempt(s)", error.Message);
    }

    [Fact]
    public async Task An_unreachable_server_after_all_attempts_is_an_ado_error_not_a_network_exception()
    {
        var script = new Script(Enumerable.Repeat<object>(new HttpRequestException("no route to host"), Attempts).ToArray());

        var error = await Assert.ThrowsAsync<AdoRequestException>(() => ClientOf(script, out _).QueryIdsAsync("SELECT 1", CancellationToken.None));

        Assert.Equal(0, error.Status);
        Assert.Contains("unreachable", error.Message);
        Assert.Contains("no route to host", error.Message);
    }

    [Fact]
    public async Task A_refused_token_is_answered_at_once_without_a_retry()
    {
        var script = new Script(Status(HttpStatusCode.Unauthorized));

        await Assert.ThrowsAsync<AdoRequestException>(() => ClientOf(script, out _).QueryIdsAsync("SELECT 1", CancellationToken.None));

        Assert.Equal(1, script.Requests);
    }

    [Fact]
    public async Task A_caller_who_cancels_is_not_retried()
    {
        using var cancelled = new CancellationTokenSource();
        var script = new Script(new TaskCanceledException("cancelled"));

        await cancelled.CancelAsync();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => ClientOf(script, out _).QueryIdsAsync("SELECT 1", cancelled.Token));

        Assert.Equal(1, script.Requests);
    }

    [Fact]
    public async Task A_pull_request_ado_does_not_know_is_null_and_a_known_one_carries_its_current_head()
    {
        var script = new Script(
            Json("""{"pullRequestId":5,"title":"t","sourceRefName":"refs/heads/f","targetRefName":"refs/heads/main","repository":{"id":"r","name":"POS"},"lastMergeSourceCommit":{"commitId":"abc"}}"""),
            new HttpResponseMessage(HttpStatusCode.NotFound) { Content = new StringContent("""{"message":"TF401180: not found"}""", Encoding.UTF8, "application/json") });
        var client = ClientOf(script, out _);

        var known = await client.GetPullRequestAsync("r", 5, CancellationToken.None);
        var unknown = await client.GetPullRequestAsync("r", 6, CancellationToken.None);

        Assert.Equal("abc", known!.SourceCommit);
        Assert.Null(unknown);
    }

    private static AdoClient ClientOf(Script script, out List<TimeSpan> waits)
    {
        var recorded = new List<TimeSpan>();

        waits = recorded;

        var retry = new AdoRetryPolicy(Attempts, FirstWait, (wait, _) =>
        {
            recorded.Add(wait);

            return Task.CompletedTask;
        });

        return new AdoClient(new HttpClient(script), Connection, retry);
    }

    private static HttpResponseMessage Status(HttpStatusCode status) => new(status) { Content = new StringContent("<html>busy</html>", Encoding.UTF8, "text/html") };

    private static HttpResponseMessage Json(string body) => new(HttpStatusCode.OK) { Content = new StringContent(body, Encoding.UTF8, "application/json") };

    // One scripted step per request: an answer, a status, or an exception to throw.
    private sealed class Script(params object[] steps) : HttpMessageHandler
    {
        private int _next;

        public int Requests => _next;

        public List<string> Bodies { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Bodies.Add(request.Content is null ? "" : await request.Content.ReadAsStringAsync(cancellationToken));

            var step = steps[_next++];

            return step switch
            {
                Exception error => throw error,
                HttpStatusCode status => Status(status),
                _ => (HttpResponseMessage)step,
            };
        }
    }
}
