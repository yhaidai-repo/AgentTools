using PowerLoom.Features.Cleanup.Cleaners;
using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.Features.Cleanup;

public static class CleanupFeature
{
    public static IServiceCollection AddCleanupFeature(this IServiceCollection services)
    {
        services.AddSingleton<ICronSource, CleanupCronSource>();
        services.AddScoped<CleanupSettingsStore>();
        services.AddScoped<LogRetentionStore>();
        services.AddScoped<CleanupLog>();
        services.AddScoped<CleanupJob>();
        services.AddScoped<IArtefactCleaner, ClosedPbiFoldersCleaner>();
        services.AddScoped<IArtefactCleaner, FailedImportsCleaner>();
        services.AddScoped<IArtefactCleaner, TrashCleaner>();
        services.AddScoped<IArtefactCleaner, RunEventsCleaner>();
        services.AddScoped<IArtefactCleaner, FailedRunEventsCleaner>();
        services.AddScoped<IArtefactCleaner, UnattributedRunEventsCleaner>();
        services.AddScoped<IArtefactCleaner, ToolCallLogCleaner>();
        services.AddScoped<IArtefactCleaner, OutsideReadsLogCleaner>();
        services.AddScoped<IArtefactCleaner, FailureReportsCleaner>();
        services.AddScoped<IArtefactCleaner, RunToolCallsCleaner>();
        services.AddStorageAreas();

        return services;
    }

    // UnattributedRunEventsCleaner is not registered here: its rows are the run events no vault owns, so they are no
    // vault's storage.
    private static void AddStorageAreas(this IServiceCollection services)
    {
        services.AddScoped<StorageMeter>();
        services.AddScoped<IStorageArea, ClosedPbiFoldersCleaner>();
        services.AddScoped<IStorageArea, FailedImportsCleaner>();
        services.AddScoped<IStorageArea, TrashCleaner>();
        services.AddScoped<IStorageArea, RunEventsCleaner>();
        services.AddScoped<IStorageArea, FailedRunEventsCleaner>();
        services.AddScoped<IStorageArea, ToolCallLogCleaner>();
        services.AddScoped<IStorageArea, OutsideReadsLogCleaner>();
        services.AddScoped<IStorageArea, FailureReportsCleaner>();
        services.AddScoped<IStorageArea, RunToolCallsCleaner>();
    }
}
