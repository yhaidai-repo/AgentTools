namespace PowerLoom.Features.GoogleCalendar;

public static class GoogleCalendarFeature
{
    public static IServiceCollection AddGoogleCalendarFeature(this IServiceCollection services)
    {
        services.AddScoped<GoogleCalendarSettingsStore>();
        services.AddScoped<VaultCalendar>();

        return services;
    }
}
