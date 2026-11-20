using System.Net;
using System.Net.Http.Headers;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using PowerLoom.Infrastructure.ServiceToken;

namespace PowerLoom.Api.Tests.ServiceToken;

// The middleware alone on a small TestServer, so the options can vary (the shared host enforces one fixed token).
public sealed class ServiceTokenMiddlewareTests
{
    private const string Token = "right-token";

    private static async Task<HttpClient> ClientAsync(string? token, string? enforce = null)
    {
        var builder = WebApplication.CreateBuilder();

        builder.WebHost.UseTestServer();
        builder.Configuration.AddInMemoryCollection(SettingsOf(token, enforce));
        builder.AddPowerLoomServiceToken();

        var app = builder.Build();

        app.UsePowerLoomServiceToken();
        app.MapMethods("/x", ["GET", "POST", "PUT", "PATCH", "DELETE"], () => "ok");
        await app.StartAsync();

        return app.GetTestClient();
    }

    // A key that is absent keeps the default; a null value would bind as false.
    private static Dictionary<string, string?> SettingsOf(string? token, string? enforce)
    {
        var settings = new Dictionary<string, string?> { ["ServiceToken:Value"] = token };

        if (enforce is not null)
        {
            settings["ServiceToken:Enforce"] = enforce;
        }

        return settings;
    }

    private static async Task<HttpStatusCode> SendAsync(HttpClient client, HttpMethod method, string? authorization = null)
    {
        using var request = new HttpRequestMessage(method, "/x");

        if (authorization is not null)
        {
            request.Headers.TryAddWithoutValidation("Authorization", authorization);
        }

        using var response = await client.SendAsync(request);

        return response.StatusCode;
    }

    [Theory]
    [InlineData("PUT")]
    [InlineData("PATCH")]
    [InlineData("POST")]
    [InlineData("DELETE")]
    public async Task Every_write_method_needs_the_token(string method)
    {
        var client = await ClientAsync(Token);

        Assert.Equal(HttpStatusCode.Unauthorized, await SendAsync(client, new HttpMethod(method)));
        Assert.Equal(HttpStatusCode.OK, await SendAsync(client, new HttpMethod(method), $"Bearer {Token}"));
    }

    [Fact]
    public async Task Reads_need_no_token()
    {
        var client = await ClientAsync(Token);

        Assert.Equal(HttpStatusCode.OK, await SendAsync(client, HttpMethod.Get));
    }

    [Fact]
    public async Task Switching_enforcement_off_lets_writes_through()
    {
        var client = await ClientAsync(Token, "false");

        Assert.Equal(HttpStatusCode.OK, await SendAsync(client, HttpMethod.Post));
        Assert.Equal(HttpStatusCode.OK, await SendAsync(client, HttpMethod.Delete, "Bearer wrong"));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("Bearer")]
    [InlineData("Bearer ")]
    [InlineData("Bearer  ")]
    [InlineData("Basic abc")]
    public async Task An_empty_token_with_enforcement_on_refuses_every_write_even_an_empty_bearer(string? authorization)
    {
        var client = await ClientAsync("");

        Assert.Equal(HttpStatusCode.Unauthorized, await SendAsync(client, HttpMethod.Post, authorization));
    }

    [Theory]
    [InlineData("bearer right-token", HttpStatusCode.OK)]
    [InlineData("BEARER right-token", HttpStatusCode.OK)]
    [InlineData("Bearer   right-token  ", HttpStatusCode.OK)]
    [InlineData("Bearer", HttpStatusCode.Unauthorized)]
    [InlineData("Bearer ", HttpStatusCode.Unauthorized)]
    [InlineData("right-token", HttpStatusCode.Unauthorized)]
    [InlineData("Bearer right-token-and-more", HttpStatusCode.Unauthorized)]
    [InlineData("Bearer right", HttpStatusCode.Unauthorized)]
    public async Task The_scheme_is_case_insensitive_and_the_value_is_trimmed_but_exact(string authorization, HttpStatusCode expected)
    {
        var client = await ClientAsync(Token);

        Assert.Equal(expected, await SendAsync(client, HttpMethod.Post, authorization));
    }

    [Fact]
    public async Task An_unparseable_enforce_value_stops_the_start_instead_of_failing_a_request()
    {
        await Assert.ThrowsAnyAsync<Exception>(() => ClientAsync(Token, "maybe"));
    }
}
