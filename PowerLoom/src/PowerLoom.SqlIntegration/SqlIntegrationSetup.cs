using Microsoft.Extensions.DependencyInjection.Extensions;
using PowerLoom.Features.Cleanup;
using PowerLoom.SqlIntegration.Features.Connections;
using PowerLoom.SqlIntegration.Features.LocalSql;
using PowerLoom.SqlIntegration.Features.LocalSql.Cleaners;
using PowerLoom.SqlIntegration.Settings;

namespace PowerLoom.SqlIntegration;

public static class SqlIntegrationSetup
{
    public static WebApplicationBuilder AddSqlIntegration(this WebApplicationBuilder builder)
    {
        builder.Services.AddScoped<ReadSqlSettingsStore>();
        builder.Services.AddScoped<ReadSqlConnections>();
        builder.Services.AddScoped<LocalSqlSettingsStore>();
        builder.Services.AddScoped<LocalSqlConnections>();
        builder.Services.AddOptions<SandboxServiceOptions>().BindConfiguration(SandboxServiceOptions.Section);
        builder.Services.AddHttpClient(SandboxProvisionedSqlHosts.HttpClientName);
        builder.Services.TryAddSingleton(TimeProvider.System);
        builder.Services.AddSingleton<IProvisionedSqlHosts, SandboxProvisionedSqlHosts>();
        builder.Services.AddSingleton<LocalSqlHostCheck>();
        builder.Services.AddSingleton<ISandboxSqlBackups, HttpSandboxSqlBackups>();
        builder.Services.AddScoped<IArtefactCleaner, SqlSnapshotsCleaner>();
        builder.Services.AddScoped<IArtefactCleaner, SqlBackupsCleaner>();
        builder.Services.AddScoped<IStorageArea, SqlSnapshotsCleaner>();
        builder.Services.AddScoped<IStorageArea, SqlBackupsCleaner>();
        builder.Services.AddSingleton<ISqlConnectionTester, RunnerSqlConnectionTester>();

        return builder;
    }
}
