using PowerLoom.SqlIntegration.Features.Connections;
using PowerLoom.SqlIntegration.Features.LocalSql;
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
        builder.Services.AddSingleton<IProvisionedSqlHosts, NoProvisionedSqlHosts>();
        builder.Services.AddSingleton<LocalSqlHostCheck>();
        builder.Services.AddSingleton<ISqlConnectionTester, RunnerSqlConnectionTester>();

        return builder;
    }
}
