using PowerLoom.Features.Agents.AgentRun;
using PowerLoom.Features.Agents.Dispatch;
using PowerLoom.Features.Agents.ToolCalls;
using PowerLoom.Features.Agents.RunOutputs;
using PowerLoom.Infrastructure.Scheduling;
using Wolverine;

namespace PowerLoom.Features.Agents;

// Dispatching the agents: their schedules, the validator and the run saga; the runner itself stays TypeScript.
public static class AgentsFeature
{
    // One dispatch at a time (claims in order) and one request to the runner at a time (its slots are counted in
    // order; the runner itself runs up to RUNNER_MAX_PARALLEL_RUNS tasks).
    private const string DispatchQueue = "dispatch";
    private const string RunnerQueue = "runner";

    public static IServiceCollection AddAgentsFeature(this IServiceCollection services)
    {
        services.AddSingleton<ICronSource, AgentCronSource>();
        services.AddScoped<RunToolCallStore>();
        services.AddRunOutputs();
        services.ConfigureWolverine(options =>
        {
            options.PublishMessage<DispatchAgent>().ToLocalQueue(DispatchQueue);
            options.LocalQueue(DispatchQueue).Sequential();
            options.PublishMessage<StartAgentRun>().ToLocalQueue(RunnerQueue);
            options.LocalQueue(RunnerQueue).Sequential();
        });

        return services;
    }
}
