using PowerLoom.Features.Status.Probes;
using PowerLoom.Features.Status.Performance;
using PowerLoom.Features.Status.Telemetry;

namespace PowerLoom.Features.Status;

public static class StatusFeature
{
    public static IServiceCollection AddStatusFeature(this IServiceCollection services)
    {
        services.AddScoped<SystemStatusReader>();
        services.AddSingleton(provider => new StatusCache(provider.GetRequiredService<IServiceScopeFactory>(), provider.GetRequiredService<TimeProvider>(), StatusCache.TtlFrom(provider.GetRequiredService<IConfiguration>())));
        services.AddHttpClient(AspireTelemetryReader.HttpClientName);
        services.AddScoped<AspireTelemetryReader>();
        services.AddSingleton<PerformanceAccumulator>();
        services.AddSingleton(provider => PerformanceRetention.From(provider.GetRequiredService<IConfiguration>()));
        services.AddScoped<PerformanceStore>();
        services.AddSingleton<PerformanceSampler>();
        services.AddHostedService(provider => provider.GetRequiredService<PerformanceSampler>());
        services.AddScoped<VaultStatusProbe>();
        services.AddScoped<MessagingStatusProbe>();
        services.AddScoped<RunsStatusProbe>();
        services.AddScoped<SyncFailuresProbe>();
        services.AddScoped<SchedulesStatusProbe>();
        services.AddScoped<ScheduledJobsProbe>();
        services.AddScoped<StalledScheduledTasksProbe>();
        services.AddScoped<BudgetStatusProbe>();
        services.AddScoped<OutsideAccessProbe>();
        services.AddScoped<CleanupStatusProbe>();
        services.AddScoped<ConfluenceStatusProbe>();

        return services;
    }
}
