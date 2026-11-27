namespace PowerLoom.Features.Schedule;

public static class ScheduleFeature
{
    public static IServiceCollection AddScheduleFeature(this IServiceCollection services)
    {
        services.AddScoped<ScheduleInputReader>();
        services.AddScoped<CapacityReader>();
        services.AddScoped<ScheduleStore>();
        services.AddScoped<ScheduleService>();

        return services;
    }
}
