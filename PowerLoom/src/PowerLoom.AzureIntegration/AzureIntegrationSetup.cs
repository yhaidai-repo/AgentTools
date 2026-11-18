using PowerLoom.AzureIntegration.Features.LocalMongo;
using PowerLoom.AzureIntegration.Features.Resources;
using PowerLoom.AzureIntegration.Settings;

namespace PowerLoom.AzureIntegration;

public static class AzureIntegrationSetup
{
    public static WebApplicationBuilder AddAzureIntegration(this WebApplicationBuilder builder)
    {
        builder.Services.AddScoped<ReadAzureSettingsStore>();
        builder.Services.AddScoped<ReadAzureResources>();
        builder.Services.AddSingleton<IAzureUserLogin, RunnerAzureUserLogin>();
        builder.Services.AddScoped<LocalMongoSettingsStore>();
        builder.Services.AddScoped<LocalMongoConnections>();
        builder.Services.AddSingleton<IProvisionedMongoHosts, SandboxProvisionedMongoHosts>();
        builder.Services.AddSingleton<LocalMongoHostCheck>();
        builder.Services.AddSingleton<ILocalMongoProvisioner, HttpLocalMongoProvisioner>();

        return builder;
    }
}
