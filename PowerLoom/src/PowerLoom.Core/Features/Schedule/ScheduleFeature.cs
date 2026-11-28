using PowerLoom.Features.Schedule.CalendarSync;

namespace PowerLoom.Features.Schedule;

public static class ScheduleFeature
{
    public static IServiceCollection AddScheduleFeature(this IServiceCollection services)
    {
        services.AddScoped<ScheduleInputReader>();
        services.AddScoped<CapacityReader>();
        services.AddScoped<ScheduleStore>();
        services.AddScoped<ScheduleTitles>();
        services.AddScoped<ScheduleCalendarReader>();
        services.AddScoped<ScheduleCalendarWriter>();
        services.AddSingleton<CalendarWriteTurns>();
        services.AddOptions<ScheduleCalendarOptions>().BindConfiguration(ScheduleCalendarOptions.Section);
        services.AddScoped<ScheduleService>();
        services.AddScoped<ScheduleProposals>();
        services.AddScoped<ScheduleProposalAnswers>();

        return services;
    }
}
