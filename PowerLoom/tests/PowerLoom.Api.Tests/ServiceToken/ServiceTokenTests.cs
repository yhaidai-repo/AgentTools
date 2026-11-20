using Alba;
using PowerLoom.Infrastructure.Health;

namespace PowerLoom.Api.Tests.ServiceToken;

[Collection(PowerLoomCollection.Name)]
public sealed class ServiceTokenTests(PowerLoomHost host)
{
    private const string WriteUrl = "/api/skills";

    [Fact]
    public async Task A_write_without_the_token_is_refused_with_problem_details()
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { name = "no-token", content = "x" }).ToUrl(WriteUrl);
            scenario.WithRequestHeader(PowerLoomHost.AnonymousMarker, "1");
            scenario.StatusCodeShouldBe(401);
            scenario.ContentTypeShouldBe("application/problem+json");
            scenario.Header("WWW-Authenticate").SingleValueShouldEqual("Bearer");
        });
    }

    [Fact]
    public async Task A_write_with_a_wrong_token_is_refused()
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { name = "wrong-token", content = "x" }).ToUrl(WriteUrl);
            scenario.WithRequestHeader("Authorization", "Bearer not-the-token");
            scenario.StatusCodeShouldBe(401);
        });
    }

    [Fact]
    public async Task A_delete_without_the_token_is_refused()
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Delete.Url("/api/reviews");
            scenario.WithRequestHeader(PowerLoomHost.AnonymousMarker, "1");
            scenario.StatusCodeShouldBe(401);
        });
    }

    // An empty skill is refused by the endpoint itself (not by the token check), and writes nothing.
    [Fact]
    public async Task A_write_with_the_token_reaches_the_endpoint()
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { name = "", content = "" }).ToUrl(WriteUrl);
            scenario.WithRequestHeader("Authorization", $"Bearer {PowerLoomHost.ServiceToken}");
            scenario.IgnoreStatusCode();
        });

        Assert.NotEqual(401, result.Context.Response.StatusCode);
    }

    // Open means "not refused for the token": /health may answer 503 while other tests leave the ticker stale.
    [Theory]
    [InlineData(HealthSetup.Path)]
    [InlineData("/api/status")]
    public async Task Reads_and_health_are_not_refused_without_the_token(string url)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Get.Url(url);
            scenario.WithRequestHeader(PowerLoomHost.AnonymousMarker, "1");
            scenario.IgnoreStatusCode();
        });

        Assert.NotEqual(401, result.Context.Response.StatusCode);
    }
}
