using PowerLoom.Contracts;
using PowerLoom.DevHubIntegration.Features.DevHub.Models;
using PowerLoom.DevHubIntegration.Settings;
using PowerLoom.DevHubIntegration.Settings.Models;
using System.Net.Http.Json;
using System.Text.Json;

namespace PowerLoom.DevHubIntegration.Features.DevHub;

// The vault's DevHub stacks for Configuration's DevHub tab, asked with the vault's DevHub token, which never leaves the API.
// A stack's dashboard link carries the Aspire dashboard's own login token: it is asked for per click and never kept.
public sealed class DevHubStacks(DevHubSettingsStore store)
{
    // None while DevHub is off for the vault or doesn't answer: the tab's state line already says which.
    public async Task<IReadOnlyList<DevHubStack>> ListAsync(string vault, CancellationToken cancellation)
    {
        var settings = await store.ReadEffectiveAsync(vault, cancellation);

        if (!settings.IsUsable())
        {
            return [];
        }

        try
        {
            return await ReadStacksAsync(settings, cancellation);
        }
        catch (Exception error) when (DevHubRequests.IsUnreachable(error) || error is JsonException)
        {
            return [];
        }
    }

    public async Task<Outcome<DevHubDashboard>> DashboardAsync(string vault, string? project, CancellationToken cancellation)
    {
        if (string.IsNullOrWhiteSpace(project))
        {
            return Outcome<DevHubDashboard>.Failure(Problem.Invalid("Name the project whose dashboard to open."));
        }

        var settings = await store.ReadEffectiveAsync(vault, cancellation);

        if (!settings.IsUsable())
        {
            return Outcome<DevHubDashboard>.Failure(Problem.Conflict($"DevHub is off for {vault} (Settings → DevHub)."));
        }

        return await AskDashboardOrSayWhyAsync(settings, project, cancellation);
    }

    private static async Task<DevHubStack[]> ReadStacksAsync(EffectiveDevHubSettings settings, CancellationToken cancellation)
    {
        using var response = await settings.GetAsync("/stacks", cancellation);

        return response.IsSuccessStatusCode ? await response.Content.ReadFromJsonAsync<DevHubStack[]>(cancellation) ?? [] : [];
    }

    private static async Task<Outcome<DevHubDashboard>> AskDashboardOrSayWhyAsync(EffectiveDevHubSettings settings, string project, CancellationToken cancellation)
    {
        try
        {
            return await AskDashboardAsync(settings, project, cancellation);
        }
        catch (Exception error) when (DevHubRequests.IsUnreachable(error))
        {
            return Outcome<DevHubDashboard>.Failure(Problem.Conflict($"DevHub at {settings.Url} doesn't answer ({error.Message})."));
        }
        catch (JsonException)
        {
            return Outcome<DevHubDashboard>.Failure(Problem.Conflict("DevHub answered without a dashboard link."));
        }
    }

    private static async Task<Outcome<DevHubDashboard>> AskDashboardAsync(EffectiveDevHubSettings settings, string project, CancellationToken cancellation)
    {
        using var response = await settings.GetAsync($"/stack/dashboard?project={Uri.EscapeDataString(project)}", cancellation);

        if (!response.IsSuccessStatusCode)
        {
            return Outcome<DevHubDashboard>.Failure(Problem.Conflict(await DetailOfAsync(response, cancellation)));
        }

        var dashboard = await response.Content.ReadFromJsonAsync<DevHubDashboard>(cancellation);

        return dashboard is null
            ? Outcome<DevHubDashboard>.Failure(Problem.Conflict("DevHub answered without a dashboard link."))
            : Outcome<DevHubDashboard>.Success(dashboard);
    }

    // DevHub's ProblemDetails say why (e.g. "aspire ps shows no dashboard for pvs. Stop the stack and start it again.").
    private static async Task<string> DetailOfAsync(HttpResponseMessage response, CancellationToken cancellation)
    {
        var body = await response.Content.ReadAsStringAsync(cancellation);

        try
        {
            return JsonDocument.Parse(body).RootElement.GetProperty("detail").GetString() ?? body;
        }
        catch (Exception error) when (error is JsonException or KeyNotFoundException or InvalidOperationException)
        {
            return $"DevHub answered {(int)response.StatusCode}.";
        }
    }
}
