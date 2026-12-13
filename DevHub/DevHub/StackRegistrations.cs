using DevSecrets.DevHub.AppHosts;
using DevSecrets.DevHub.Checkouts;
using DevSecrets.DevHub.Projects;
using DevSecrets.DevHub.Sources;
using DevSecrets.DevHub.Stacks;

namespace DevSecrets.DevHub;

public static class StackRegistrations
{
    // Everything behind the stack endpoints. Needs DevHubOptions, TimeProvider, ScriptRunner, SourceGit, DevSecretsFiles and
    // DevSecretValues.
    public static IServiceCollection AddStacks(this IServiceCollection services)
    {
        services.AddSingleton<StackFolders>();
        services.AddSingleton<ProjectLocator>();
        services.AddSingleton<StackRegistry>();
        services.AddSingleton<IAspireCli, AspireCli>();
        services.AddSingleton<AppHostFolder>();
        services.AddSingleton<AppHostDriver>();
        services.AddSingleton<IPortProbe, PortProbe>();
        services.AddSingleton<IAppHostProcesses, AppHostProcesses>();
        services.AddSingleton<ResourceWaiter>();
        services.AddSingleton<LogRedactor>();
        services.AddSingleton<WorkerChecks>();
        services.AddSingleton<ResourceStarter>();
        services.AddSingleton<StackLogs>();
        services.AddSingleton<WorkerConfigRestore>();
        services.AddSingleton<AppHostShutdown>();
        services.AddSingleton<ReposRoots>();
        services.AddSingleton<CheckoutIdentity>();
        services.AddSingleton<CheckoutInspector>();
        services.AddSingleton<CheckoutValidator>();
        services.AddSingleton<CheckoutCopies>();
        services.AddSingleton<BranchWorktrees>();
        services.AddSingleton<RepoRoots>();
        services.AddSingleton<StackLauncher>();
        services.AddSingleton<SourceIdentity>();
        services.AddSingleton<StackStatusReader>();
        services.AddSingleton<StackRequestValidator>();
        services.AddSingleton<StackService>();
        services.AddSingleton<ServiceRuns>();
        services.AddSingleton<ServiceOperations>();

        return services;
    }
}
