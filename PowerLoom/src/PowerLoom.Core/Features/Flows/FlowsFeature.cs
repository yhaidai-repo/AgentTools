using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Pbis.BugBatches;
using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.Features.Flows;

public static class FlowsFeature
{
    public static IServiceCollection AddFlowsFeature(this IServiceCollection services)
    {
        services.AddScoped<FlowCatalogue>();
        services.AddScoped<FlowExecutions>();
        services.AddScoped<FlowTriggerRuns>();
        services.AddScoped<SyncTriggerPublisher>();
        services.AddScoped<BugBatchStarter>();
        services.AddScoped<FlowRunTargets>();
        services.AddScoped<FlowStartOverTargets>();
        services.AddScoped<FlowAdvancer>();
        services.AddSingleton<ICronSource, FlowCronSource>();
        services.AddSingleton<ICronSource, PendingTriggerCronSource>();

        return services;
    }
}
