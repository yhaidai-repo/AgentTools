using System.Net.Http.Json;
using System.Text.Json;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Client;

// The two calls to a provider's token endpoint: trading a sign-in's code (PKCE) and trading a refresh token. Both send the secret of the
// client the mailbox signs in with (MailProviders.AppOf); the answers are the provider's.
public sealed class OAuthTokens(IHttpClientFactory httpClients)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower };

    public Task<TokenResponse> ExchangeCodeAsync(string kind, MailOAuthClients clients, MailOAuthApp app, string code, string verifier, string redirectUri, CancellationToken cancellation)
    {
        return PostAsync(kind, clients, app, new() { ["grant_type"] = "authorization_code", ["code"] = code, ["code_verifier"] = verifier, ["redirect_uri"] = redirectUri }, cancellation);
    }

    public Task<TokenResponse> RefreshAsync(string kind, MailOAuthClients clients, MailOAuthApp app, string refreshToken, CancellationToken cancellation)
    {
        return PostAsync(kind, clients, app, new() { ["grant_type"] = "refresh_token", ["refresh_token"] = refreshToken, ["scope"] = MailProviders.Scope(kind) }, cancellation);
    }

    private async Task<TokenResponse> PostAsync(string kind, MailOAuthClients clients, MailOAuthApp app, Dictionary<string, string> grant, CancellationToken cancellation)
    {
        grant["client_id"] = app.ClientId;
        grant["client_secret"] = app.ClientSecret;

        using var http = httpClients.CreateClient(MailIntegrationSetup.HttpClientName);
        using var response = await http.PostAsync(MailProviders.TokenUrl(kind, clients), new FormUrlEncodedContent(grant), cancellation);

        await MailHttp.EnsureSuccessAsync(response, "The sign-in service", cancellation);

        return await response.Content.ReadFromJsonAsync<TokenResponse>(Json, cancellation) ?? throw new MailRequestException(502, "The sign-in service returned an empty answer.");
    }
}
