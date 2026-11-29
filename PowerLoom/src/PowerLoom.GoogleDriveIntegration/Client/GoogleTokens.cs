using System.Collections.Concurrent;
using System.Text.Json;
using PowerLoom.Features.GoogleAccount.Models;
using PowerLoom.GoogleDriveIntegration.Client.Models;

namespace PowerLoom.GoogleDriveIntegration.Client;

// Google's OAuth token endpoint, for Drive and Calendar: it trades a sign-in's code or a refresh token for tokens.
public sealed class GoogleTokens(GoogleHttp google, TimeProvider clock)
{
    private const string TokenUrl = "https://oauth2.googleapis.com/token";

    // An access token is renewed a minute before Google says it expires.
    private static readonly TimeSpan ExpiryMargin = TimeSpan.FromMinutes(1);

    // The token endpoint answers in snake_case (access_token), unlike Google's APIs.
    private static readonly JsonSerializerOptions TokenJson = new(JsonSerializerDefaults.Web) { PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower };

    private readonly ConcurrentDictionary<(GoogleClient Client, string RefreshToken), GoogleAccessToken> _kept = new();

    public async Task<GoogleTokenAnswer> ExchangeAsync(GoogleClient client, Dictionary<string, string> grant, CancellationToken cancellation)
    {
        grant["client_id"] = client.Id;
        grant["client_secret"] = client.Secret;

        using var request = new HttpRequestMessage(HttpMethod.Post, TokenUrl) { Content = new FormUrlEncodedContent(grant) };
        using var response = await google.SendAsync(request, cancellation);

        return await GoogleHttp.ReadAsync<GoogleTokenAnswer>(response, TokenJson, cancellation);
    }

    /// <summary>An access token for the signed-in account, kept until shortly before it expires.</summary>
    public async Task<string> AccessTokenAsync(GoogleClient client, string refreshToken, CancellationToken cancellation)
    {
        if (_kept.TryGetValue((client, refreshToken), out var kept) && kept.ExpiresAt > clock.GetUtcNow())
            return kept.Token;

        var answer = await ExchangeAsync(client, new() { ["grant_type"] = "refresh_token", ["refresh_token"] = refreshToken }, cancellation);
        var expiresAt = clock.GetUtcNow() + TimeSpan.FromSeconds(answer.ExpiresIn) - ExpiryMargin;

        _kept[(client, refreshToken)] = new GoogleAccessToken(answer.AccessToken, expiresAt);

        return answer.AccessToken;
    }
}
