using PowerLoom.Features.Vaults.Add;
using PowerLoom.Features.Vaults.Notes;
using PowerLoom.Features.Vaults.Trash;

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
        services.AddSingleton<VaultInitializer>();
        services.AddScoped<VaultReviewSchedule>();
        // After the database migrator (registered first): it reads the connected vaults.
        services.AddHostedService<OwnedFilesRefresher>();

        return services;
    }
}
