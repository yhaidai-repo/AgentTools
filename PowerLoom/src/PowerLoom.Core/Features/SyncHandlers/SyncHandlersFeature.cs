namespace PowerLoom.Features.SyncHandlers;

public static class SyncHandlersFeature
{
    public static IServiceCollection AddSyncHandlersFeature(this IServiceCollection services)
    {
        services.AddScoped<SyncHandlersStore>();

        return services;
    }
}
