namespace PowerLoom.Features.ImportSources;

// The vault's import settings (the schedule and the cap per run, shared by the mail sync and the meetings import) and the import inbox
// folder the meetings import reads. The mail itself comes from connected mailboxes (the Mail integration).
public static class ImportSourcesFeature
{
    public static IServiceCollection AddImportSourcesFeature(this IServiceCollection services)
    {
        services.AddOptions<ImportOptions>().BindConfiguration(ImportOptions.Section);
        services.AddScoped<ImportSettingsStore>();

        return services;
    }
}
