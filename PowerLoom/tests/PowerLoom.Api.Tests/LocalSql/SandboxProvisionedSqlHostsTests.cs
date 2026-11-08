using System.Net;
using System.Text;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using PowerLoom.SqlIntegration.Features.LocalSql;

namespace PowerLoom.Api.Tests.LocalSql;

public sealed class SandboxProvisionedSqlHostsTests
{
    private const string Listing = """[{"vault":"v","name":"one","host":"powerloom-sql-v-one","state":"running"},{"vault":"v","name":"two","host":"powerloom-sql-v-two","state":"exited"}]""";

    [Theory]
    [InlineData("powerloom-sql-v-one")]
    [InlineData("POWERLOOM-SQL-V-TWO")]
    [InlineData(" powerloom-sql-v-one ")]
    public void A_host_the_service_lists_is_provisioned_in_any_case(string host)
    {
        var hosts = HostsAnswering(Listing);

        Assert.True(hosts.Contains(host));
    }

    [Theory]
    [InlineData("powerloom-sql-v-three")]
    [InlineData("powerloom-sql-v")]
    [InlineData("powerloom-sql-v-one.example.com")]
    [InlineData("")]
    [InlineData(" ")]
    public void A_host_the_service_does_not_list_is_not_provisioned(string host)
    {
        var hosts = HostsAnswering(Listing);

        Assert.False(hosts.Contains(host));
    }

    [Theory]
    [InlineData("10.0.0.5")]
    [InlineData("::1")]
    [InlineData("[::1]")]
    [InlineData("192.168.1.20")]
    public void An_address_is_never_provisioned_even_when_the_service_lists_it(string address)
    {
        var hosts = HostsAnswering($$"""[{"host":"{{address}}"},{"host":"powerloom-sql-v-one"}]""");

        Assert.False(hosts.Contains(address));
        Assert.True(hosts.Contains("powerloom-sql-v-one"));
    }

    [Fact]
    public void A_service_that_is_down_means_no_provisioned_host()
    {
        var hosts = HostsFor(new FakeSandbox(_ => throw new HttpRequestException("connection refused")));

        Assert.False(hosts.Contains("powerloom-sql-v-one"));
    }

    [Fact]
    public void A_service_that_times_out_means_no_provisioned_host()
    {
        var hosts = HostsFor(new FakeSandbox(_ => throw new TaskCanceledException("timed out")));

        Assert.False(hosts.Contains("powerloom-sql-v-one"));
    }

    [Theory]
    [InlineData(HttpStatusCode.InternalServerError)]
    [InlineData(HttpStatusCode.Unauthorized)]
    [InlineData(HttpStatusCode.NotFound)]
    public void A_service_that_answers_an_error_means_no_provisioned_host(HttpStatusCode status)
    {
        var hosts = HostsFor(new FakeSandbox(_ => Answer(status, Listing)));

        Assert.False(hosts.Contains("powerloom-sql-v-one"));
    }

    [Theory]
    [InlineData("not json at all")]
    [InlineData("")]
    [InlineData("null")]
    [InlineData("""{"host":"powerloom-sql-v-one"}""")]
    [InlineData("""["powerloom-sql-v-one"]""")]
    [InlineData("""[{"host":"powerloom-sql-v-one"}""")]
    public void An_answer_that_is_not_a_list_of_hosts_means_no_provisioned_host(string body)
    {
        var hosts = HostsAnswering(body);

        Assert.False(hosts.Contains("powerloom-sql-v-one"));
    }

    [Fact]
    public void A_row_without_a_host_is_skipped_and_the_others_still_count()
    {
        var hosts = HostsAnswering("""[null,{"name":"x"},{"host":null},{"host":""},{"host":"powerloom-sql-v-one"}]""");

        Assert.True(hosts.Contains("powerloom-sql-v-one"));
        Assert.False(hosts.Contains(""));
    }

    [Fact]
    public void The_list_is_asked_once_within_the_cache_window_and_again_after_it()
    {
        var service = new FakeSandbox(_ => Answer(HttpStatusCode.OK, Listing));
        var clock = new TestClock();
        var hosts = HostsFor(service, clock: clock);

        hosts.Contains("powerloom-sql-v-one");
        clock.Advance(TimeSpan.FromSeconds(9));
        hosts.Contains("powerloom-sql-v-two");
        hosts.Contains("powerloom-sql-v-nine");

        Assert.Single(service.Requests);

        clock.Advance(TimeSpan.FromSeconds(2));
        hosts.Contains("powerloom-sql-v-one");

        Assert.Equal(2, service.Requests.Count);
    }

    [Fact]
    public void A_container_started_after_the_cache_window_is_seen_and_one_removed_is_dropped()
    {
        var body = Listing;
        var clock = new TestClock();
        var hosts = HostsFor(new FakeSandbox(_ => Answer(HttpStatusCode.OK, body)), clock: clock);

        Assert.True(hosts.Contains("powerloom-sql-v-two"));

        body = """[{"host":"powerloom-sql-v-three"}]""";
        clock.Advance(TimeSpan.FromSeconds(11));

        Assert.True(hosts.Contains("powerloom-sql-v-three"));
        Assert.False(hosts.Contains("powerloom-sql-v-two"));
    }

    [Fact]
    public void A_failed_answer_is_kept_for_the_window_too_so_a_down_service_is_not_hammered()
    {
        var service = new FakeSandbox(_ => throw new HttpRequestException("connection refused"));
        var clock = new TestClock();
        var hosts = HostsFor(service, clock: clock);

        hosts.Contains("powerloom-sql-v-one");
        hosts.Contains("powerloom-sql-v-two");

        Assert.Single(service.Requests);
    }

    [Theory]
    [InlineData("", "token")]
    [InlineData("http://sandbox:3000", "")]
    [InlineData("http://sandbox:3000", "  ")]
    [InlineData("", "")]
    [InlineData("not a url", "token")]
    [InlineData("ftp://sandbox:3000", "token")]
    public void Without_a_url_and_a_token_nothing_is_provisioned_and_the_service_is_not_called(string url, string token)
    {
        var service = new FakeSandbox(_ => Answer(HttpStatusCode.OK, Listing));
        var hosts = HostsFor(service, url, token);

        Assert.False(hosts.Contains("powerloom-sql-v-one"));
        Assert.Empty(service.Requests);
    }

    [Fact]
    public void The_list_is_read_with_a_get_of_sql_local_and_the_bearer_token()
    {
        var service = new FakeSandbox(_ => Answer(HttpStatusCode.OK, Listing));
        var hosts = HostsFor(service, "http://sandbox:3000/", "secret-token");

        hosts.Contains("powerloom-sql-v-one");

        var request = Assert.Single(service.Requests);

        Assert.Equal(HttpMethod.Get, request.Method);
        Assert.Equal("http://sandbox:3000/sql-local", request.Uri);
        Assert.Equal("Bearer secret-token", request.Authorization);
    }

    [Fact]
    public void The_host_check_accepts_a_listed_name_with_a_port_and_refuses_an_address()
    {
        var hosts = HostsAnswering("""[{"host":"powerloom-sql-v-one"},{"host":"10.0.0.5"}]""");
        var check = new LocalSqlHostCheck(hosts);

        Assert.Null(check.ProblemOf("Server=PowerLoom-Sql-V-One,1433;User ID=sa;Password=x"));
        Assert.Null(check.ProblemOf("Server=tcp:powerloom-sql-v-one,1433"));
        Assert.NotNull(check.ProblemOf("Server=powerloom-sql-v-three,1433"));
        Assert.NotNull(check.ProblemOf("Server=10.0.0.5,1433"));
    }

    [Fact]
    public void The_host_check_keeps_the_loopback_rule_when_the_service_is_down()
    {
        var hosts = HostsFor(new FakeSandbox(_ => throw new HttpRequestException("connection refused")));
        var check = new LocalSqlHostCheck(hosts);

        Assert.Null(check.ProblemOf("Server=localhost,1433"));
        Assert.Null(check.ProblemOf("Server=127.0.0.1"));
        Assert.NotNull(check.ProblemOf("Server=powerloom-sql-v-one,1433"));
    }

    private static SandboxProvisionedSqlHosts HostsAnswering(string body) =>
        HostsFor(new FakeSandbox(_ => Answer(HttpStatusCode.OK, body)));

    private static SandboxProvisionedSqlHosts HostsFor(FakeSandbox service, string url = "http://sandbox:3000", string token = "token", TestClock? clock = null)
    {
        var options = Options.Create(new SandboxServiceOptions { Url = url, Token = token });

        return new SandboxProvisionedSqlHosts(new FakeClients(service), options, clock ?? new TestClock(), NullLogger<SandboxProvisionedSqlHosts>.Instance);
    }

    private static HttpResponseMessage Answer(HttpStatusCode status, string body) =>
        new(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };

    private sealed record SeenRequest(HttpMethod Method, string Uri, string? Authorization);

    private sealed class FakeSandbox(Func<HttpRequestMessage, HttpResponseMessage> answer) : HttpMessageHandler
    {
        public List<SeenRequest> Requests { get; } = [];

        protected override HttpResponseMessage Send(HttpRequestMessage request, CancellationToken cancellation)
        {
            Requests.Add(new SeenRequest(request.Method, request.RequestUri!.ToString(), request.Headers.Authorization?.ToString()));

            return answer(request);
        }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellation) =>
            Task.FromResult(Send(request, cancellation));
    }

    private sealed class FakeClients(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);
    }

    private sealed class TestClock : TimeProvider
    {
        private DateTimeOffset now = new(2026, 11, 8, 12, 0, 0, TimeSpan.Zero);

        public override DateTimeOffset GetUtcNow() => now;

        public void Advance(TimeSpan by) => now += by;
    }
}
