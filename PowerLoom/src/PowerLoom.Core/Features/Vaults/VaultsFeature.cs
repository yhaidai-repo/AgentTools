using PowerLoom.Features.Vaults.Add;
using PowerLoom.Features.Vaults.Notes;
using PowerLoom.Features.Vaults.Trash;
using PowerLoom.Features.Vaults.WorkHours;

namespace PowerLoom.Features.Vaults;

public static class VaultsFeature
{
    public static IServiceCollection AddVaultsFeature(this IServiceCollection services)
    {
        services.AddSingleton<TrashFolder>();
        services.AddSingleton<VaultNoteGuard>();
        services.AddSingleton<VaultNotes>();
        services.AddSingleton<McpConnectionFile>();
        services.AddSingleton<CodexConfigFile>();
        services.AddSingleton<GitIgnoreFile>();
        services.AddSingleton<VaultInitializer>();
        services.AddScoped<VaultReviewSchedule>();
        services.AddScoped<WorkHoursSettingsStore>();
        // After the database migrator (registered first): it reads the connected vaults.
        services.AddHostedService<OwnedFilesRefresher>();

        return services;
    }
}
