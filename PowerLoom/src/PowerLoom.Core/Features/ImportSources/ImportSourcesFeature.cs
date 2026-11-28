namespace PowerLoom.Features.ImportSources;

// The vault's import settings (the schedule and the cap per run of the mail sync). The mail itself comes from connected mailboxes (the Mail
// integration).
public static class ImportSourcesFeature
{
    public static IServiceCollection AddImportSourcesFeature(this IServiceCollection services)
    {
        services.AddScoped<ImportSettingsStore>();

        return services;
    }
}
