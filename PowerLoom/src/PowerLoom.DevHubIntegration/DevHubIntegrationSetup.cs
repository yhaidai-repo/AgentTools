using PowerLoom.DevHubIntegration.Features.BrowserArtefacts;
using PowerLoom.DevHubIntegration.Features.LocalBranches;
using PowerLoom.Features.Cleanup;
using PowerLoom.Infrastructure.LocalBranches;
using PowerLoom.DevHubIntegration.Features.DevHub;
using PowerLoom.DevHubIntegration.Settings;

namespace PowerLoom.DevHubIntegration;

public static class DevHubIntegrationSetup
{
    public static WebApplicationBuilder AddDevHubIntegration(this WebApplicationBuilder builder)
    {
        builder.Services.AddOptions<DevHubInstallationOptions>().BindConfiguration(DevHubInstallationOptions.Section);
        builder.Services.AddScoped<DevHubSettingsStore>();
        builder.Services.AddScoped<DevHubConnection>();
        builder.Services.AddSingleton<IDevHubTester, RunnerDevHubTester>();
        builder.Services.AddScoped<ILocalBranches, DevHubLocalBranches>();
        // The browser's recordings are the browser service's since 2026-10-30; their cleanup stays here with the runs'.
        builder.Services.AddOptions<BrowserServiceOptions>().BindConfiguration(BrowserServiceOptions.Section);
        builder.Services.AddHttpClient(HttpBrowserArtefacts.HttpClientName);
        builder.Services.AddSingleton<IBrowserArtefacts, HttpBrowserArtefacts>();
        builder.Services.AddScoped<IArtefactCleaner, BrowserArtefactsCleaner>();
        builder.Services.AddScoped<IStorageArea, BrowserArtefactsCleaner>();

        return builder;
    }
}
