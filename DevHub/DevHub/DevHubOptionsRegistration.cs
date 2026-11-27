using DevSecrets.DevHub.AppHosts;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub;

public static class DevHubOptionsRegistration
{
    private const string NoStore = "No dev-secrets store configured: set DEV_SECRETS_VALUES_DIR to your store folder (PowerLoom's installer does it) and start DevHub with Start-DevHub.ps1.";

    // DevHub's settings, refused at start with what to do when something it needs is missing.
    public static IServiceCollection AddCheckedDevHubOptions(this IServiceCollection services)
    {
        services.AddOptions<DevHubOptions>()
            .BindConfiguration(DevHubOptions.Section)
            .Validate(o => o.Token.Length >= 32, "DevHub:Token must have at least 32 characters (start DevHub with Start-DevHub.ps1).")
            .Validate(o => File.Exists(Path.Combine(o.ScriptsDir, "Use-DevSecrets.ps1")), "DevHub:ScriptsDir must be the DevHub tool folder.")
            .Validate(o => File.Exists(Path.Combine(o.ScriptsDir, "DevHub.AppHost", AppHostFolder.ProjectFileName)), "DevHub:ScriptsDir must hold the DevHub.AppHost project.")
            .Validate(o => o.CanStartWithProjectDir, "DevHub:ProjectDir must hold the project's manifest.json (start DevHub with Start-DevHub.ps1).")
            .Validate(o => o.HasValuesDir, NoStore)
            .Validate(o => o.CanStartWithValuesDir, "DevHub:ValuesDir must hold values.dev.json.")
            .ValidateOnStart();

        return services;
    }
}
