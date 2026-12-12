using PowerLoom.Features.Flows.Coordinator;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Mail;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Features.Pbis.BugBatches;
using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.Features.Flows;

public static class FlowsFeature
{
    public static IServiceCollection AddFlowsFeature(this IServiceCollection services)
    {
        services.AddScoped<FlowCatalogue>();
        services.AddScoped<DocsFromDraftsFlow>();
        services.AddScoped<FlowExecutions>();
        services.AddScoped<FlowRunStops>();
        services.AddScoped<FlowTriggerRuns>();
        services.AddScoped<SyncTriggerPublisher>();
        services.AddScoped<BugBatchStarter>();
        services.AddScoped<FlowRunTargets>();
        services.AddScoped<MailTaskAttachments>();
        services.AddScoped<FlowStartOverTargets>();
        services.AddScoped<FlowTargetGuard>();
        services.AddOptions<FlowTriggerOptions>()
            .BindConfiguration(FlowTriggerOptions.Section)
            .Validate(options => options.MaxWaitDays >= 1, "FlowTriggers:MaxWaitDays must be at least 1: a smaller value gives up every waiting event at once.")
            .ValidateOnStart();
        services.AddSingleton<FlowTickLog>();
        services.AddScoped<FlowAdvancer>();
        services.AddScoped<CoordinatorResolution>();
        services.AddSingleton<ICronSource, FlowCronSource>();
        services.AddSingleton<ICronSource, PendingTriggerCronSource>();
        services.AddSingleton<ICronSource, FlowScheduleCronSource>();

        return services;
    }
}
