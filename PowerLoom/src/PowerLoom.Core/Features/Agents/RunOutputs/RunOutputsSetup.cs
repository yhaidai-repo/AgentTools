using PowerLoom.Features.Agents.RunOutputs.Handlers;

namespace PowerLoom.Features.Agents.RunOutputs;

public static class RunOutputsSetup
{
    // A new kind of run output is one more handler here.
    public static IServiceCollection AddRunOutputs(this IServiceCollection services)
    {
        services.AddScoped<RunOutputsCommit>();
        services.AddScoped<SatisfiedTasksAfterCommit>();
        services.AddScoped<IRunOutputHandler, PlanOutputHandler>();
        services.AddScoped<IRunOutputHandler, ReviewReadersOutputHandler>();
        services.AddScoped<IRunOutputHandler, BuildOutputHandler>();
        services.AddScoped<IRunOutputHandler, HandOverNoteOutputHandler>();
        services.AddScoped<IRunOutputHandler, EstimateOutputHandler>();
        services.AddScoped<IRunOutputHandler, ResultOutputHandler>();
        services.AddScoped<IRunOutputHandler, WorkBranchOutputHandler>();
        services.AddScoped<IRunOutputHandler, BranchReviewOutputHandler>();
        services.AddScoped<IRunOutputHandler, PbiSkillsOutputHandler>();
        services.AddScoped<IRunOutputHandler, PbiPagesOutputHandler>();
        services.AddScoped<IRunOutputHandler, TestCasesOutputHandler>();
        services.AddScoped<IRunOutputHandler, ReviewCommentsOutputHandler>();
        services.AddScoped<IRunOutputHandler, ReviewSummaryOutputHandler>();
        services.AddScoped<IRunOutputHandler, ItemsOutputHandler>();
        services.AddScoped<IRunOutputHandler, FindingSubmitOutputHandler>();
        services.AddScoped<IRunOutputHandler, ItemDependenciesOutputHandler>();
        services.AddScoped<IRunOutputHandler, SupersedeResultsOutputHandler>();
        services.AddScoped<IRunOutputHandler, RefinementOutputHandler>();
        services.AddScoped<IRunOutputHandler, RepoConfirmationOutputHandler>();
        services.AddScoped<IRunOutputHandler, CoordinationDecisionOutputHandler>();
        services.AddScoped<IRunOutputHandler, CoordinationPlanOutputHandler>();

        return services;
    }
}
