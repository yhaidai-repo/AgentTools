namespace PowerLoom.Features.Schedule;

public static class ScheduleFeature
{
    public static IServiceCollection AddScheduleFeature(this IServiceCollection services)
    {
        services.AddScoped<ScheduleInputReader>();
        services.AddScoped<CapacityReader>();
        services.AddScoped<ScheduleStore>();
        services.AddScoped<ScheduleService>();
        services.AddScoped<ScheduleProposals>();
        services.AddScoped<ScheduleProposalAnswers>();

        return services;
    }
}
