using System.Text.Json;
using DevSecrets.DevHub.AppHosts;
using DevSecrets.DevHub.Models;
using LogLine = DevSecrets.DevHub.Models.LogLine;

namespace DevHub.AppHost.Tests.AppHosts;

// What DevHub reads of the CLI's output, and what it never passes on.
public sealed class CliOutputTests
{
    private const string Describe = """
        Connecting to the AppHost...
        {"resources":[
          {"name":"api-abc","displayName":"api","resourceType":"Project","state":"Running","healthStatus":"Healthy",
           "properties":{"target.orders":"local","project.path":"D:/x/Api.csproj"},
           "urls":[{"name":"http","url":"http://localhost:6101"}],
           "environment":{"Db":"plain value that must not be kept"},"commands":{"stop":{}},"healthReports":{"a":{}}},
          {"name":"value-dev-key","displayName":"value-dev-key","resourceType":"Parameter","state":"Running"},
          {"name":"worker-def","displayName":"worker","resourceType":"Project","state":"NotStarted"}
        ]}
        """;

    [Fact]
    public void Describe_keeps_name_state_health_targets_and_urls_only()
    {
        var resources = DescribeParser.Parse(Describe);

        Assert.Equal(["api", "worker"], resources.Select(resource => resource.Name));
        Assert.Equal(("Running", "Healthy"), (resources[0].State, resources[0].Health));
        Assert.Equal("local", resources[0].Targets["orders"]);
        Assert.Single(resources[0].Targets);
        Assert.Equal(["http://localhost:6101"], resources[0].Urls);
        Assert.Empty(resources[1].Urls);
        Assert.Null(resources[1].Health);

        var compact = JsonSerializer.Serialize(resources);

        Assert.DoesNotContain("must not be kept", compact);
        Assert.True(compact.Length < 500, compact);
    }

    [Theory]
    [InlineData("")]
    [InlineData("No running AppHost.")]
    [InlineData("{ not json")]
    public void Describe_of_anything_else_has_no_resources(string output)
    {
        Assert.Empty(DescribeParser.Parse(output));
    }

    [Fact]
    public void Logs_are_read_from_the_JSON_with_their_error_flag()
    {
        var lines = LogParser.Parse("""{"logs":[{"resourceName":"api","content":"started","isError":false},{"content":"boom","isError":true}]}""");

        Assert.Equal([new LogLine("started", false), new LogLine("boom", true)], lines);
    }

    [Fact]
    public void Logs_in_another_shape_are_plain_lines()
    {
        var lines = LogParser.Parse("started\r\n{\"level\":\"info\"} ready\n");

        Assert.Equal([new LogLine("started", false), new LogLine("{\"level\":\"info\"} ready", false)], lines);
    }

    [Theory]
    [InlineData("Dashboard: http://localhost:15180/login?t=abc123def", "Dashboard: http://localhost:15180/login?t=<hidden>")]
    [InlineData("{\"dashboardUrl\":\"http://localhost:1/login?t=abc\",\"x\":1}", "{\"dashboardUrl\":\"http://localhost:1/login?t=<hidden>\",\"x\":1}")]
    [InlineData("http://h/page?a=1&T=zzz&b=2", "http://h/page?a=1&T=<hidden>&b=2")]
    public void The_dashboard_login_token_is_cut_out(string text, string expected)
    {
        Assert.Equal(expected, CliRedactor.Clean(text));
    }

    [Fact]
    public void The_tail_of_a_failed_call_is_cleaned()
    {
        var tail = CliRedactor.Tail(new CliResult(1, "see /login?t=abc\n", "failed"));

        Assert.Equal(["see /login?t=<hidden>", "failed"], tail);
    }

    [Fact]
    public void An_AppHost_is_running_when_ps_lists_a_project_in_its_folder()
    {
        var folder = Path.Combine(Path.GetTempPath(), "apphosts", "shop");
        var output = JsonSerializer.Serialize(new[] { new { appHostPath = Path.Combine(folder, "DevHub.AppHost.csproj") } });

        Assert.True(RunningAppHosts.Contain(output, folder));
        Assert.False(RunningAppHosts.Contain(output, folder + "-two"));
        Assert.False(RunningAppHosts.Contain("[]", folder));
        Assert.Throws<AspireCliException>(() => RunningAppHosts.Contain("no list", folder));
    }
}
