using PowerLoom.Features.Tasks.CreateTask;
using PowerLoom.Features.Tasks.Schedules;
using PowerLoom.Features.Tasks.StopTask;
using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.Features.Tasks;

public static class TasksFeature
{
    public static IServiceCollection AddTasksFeature(this IServiceCollection services)
    {
        services.AddScoped<TaskScheduling>();
        services.AddScoped<CustomTaskTypes>();
        services.AddScoped<TaskCreation>();
        services.AddScoped<TaskNotes.TaskNotes>();
        services.AddScoped<TaskStops>();
        services.AddSingleton<ScopedTaskStops>();
        services.AddSingleton<ICronSource, TaskScheduleCronSource>();

        return services;
    }
}
