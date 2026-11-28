namespace PowerLoom.Features.Updates;

public static class UpdatesFeature
{
    public static IServiceCollection AddUpdatesFeature(this IServiceCollection services)
    {
        services.AddOptions<UpdatesOptions>().BindConfiguration(UpdatesOptions.Section);
        services.AddScoped<UpdateCoordinator>();
        services.AddSingleton<UpdaterToken>();

        return services;
    }
}
