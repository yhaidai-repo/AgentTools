using PowerLoom.DevHubIntegration.Settings.Models;
using System.Net.Http.Headers;

namespace PowerLoom.DevHubIntegration.Settings;

// A call to the vault's DevHub with the vault's DevHub token, which never leaves the API; shared by every feature that asks it.
public static class DevHubRequests
{
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(20) };

    public static bool IsUsable(this EffectiveDevHubSettings settings) => settings.Enabled && !string.IsNullOrWhiteSpace(settings.Token);

    public static bool IsUnreachable(Exception error) => error is HttpRequestException or TaskCanceledException;

    public static async Task<HttpResponseMessage> GetAsync(this EffectiveDevHubSettings settings, string pathAndQuery, CancellationToken cancellation)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, $"{settings.Url.TrimEnd('/')}{pathAndQuery}");

        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", settings.Token);

        return await Http.SendAsync(request, cancellation);
    }
}
