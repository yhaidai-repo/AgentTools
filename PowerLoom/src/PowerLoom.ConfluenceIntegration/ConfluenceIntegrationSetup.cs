using PowerLoom.ConfluenceIntegration.Client;
using PowerLoom.ConfluenceIntegration.Features.Connection;
using PowerLoom.ConfluenceIntegration.Features.Pages;
using PowerLoom.ConfluenceIntegration.Settings;
using PowerLoom.ConfluenceIntegration.Status;

namespace PowerLoom.ConfluenceIntegration;

public static class ConfluenceIntegrationSetup
{
    public const string HttpClientName = "confluence";

    private static readonly TimeSpan RequestTimeout = TimeSpan.FromSeconds(20);

    public static WebApplicationBuilder AddConfluenceIntegration(this WebApplicationBuilder builder)
    {
        builder.Services.AddOptions<ConfluenceOptions>().BindConfiguration(ConfluenceOptions.Section);
        builder.Services.AddHttpClient(HttpClientName).ConfigureHttpClient(client => client.Timeout = RequestTimeout).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
        builder.Services.AddSingleton<IConfluenceClientFactory, ConfluenceClientFactory>();
        builder.Services.AddScoped<PageSync>();
        builder.Services.AddScoped<ConfluenceSettingsStore>();
        builder.Services.AddScoped<ConfluenceConnectionChecker>();
        builder.Services.AddHostedService<ConfluenceStatusReporter>();

        return builder;
    }
}
