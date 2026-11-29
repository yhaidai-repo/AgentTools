using PowerLoom.Features.GoogleAccount;
using PowerLoom.Features.GoogleCalendar;
using PowerLoom.GoogleDriveIntegration.Client;
using PowerLoom.GoogleDriveIntegration.Features.Calendar;
using PowerLoom.GoogleDriveIntegration.Features.Connection;
using PowerLoom.GoogleDriveIntegration.Settings;

namespace PowerLoom.GoogleDriveIntegration;

public static class GoogleDriveIntegrationSetup
{
    public const string HttpClientName = "google";

    public static WebApplicationBuilder AddGoogleDriveIntegration(this WebApplicationBuilder builder)
    {
        builder.Services.AddHttpClient(HttpClientName);
        builder.Services.AddSingleton<GoogleHttp>();
        builder.Services.AddSingleton<GoogleTokens>();
        builder.Services.AddSingleton<IGoogleApi, GoogleApi>();
        builder.Services.AddSingleton<ICalendarApi, GoogleCalendarApi>();
        builder.Services.AddScoped<IGoogleCalendarAccounts, GoogleCalendarAccounts>();
        builder.Services.AddScoped<IGoogleOAuthClients, GoogleOAuthClients>();
        builder.Services.AddScoped<GoogleCalendarConnection>();
        builder.Services.AddScoped<GoogleDriveSettingsStore>();
        builder.Services.AddScoped<GoogleDriveConnection>();

        return builder;
    }
}
