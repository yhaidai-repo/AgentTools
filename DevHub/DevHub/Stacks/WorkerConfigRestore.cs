using DevSecrets.DevHub.Models;
using Microsoft.Extensions.Options;

namespace DevSecrets.DevHub.Stacks;

// A background host's worker configuration is written into its build output and put back by its after-stop hook. The
// AppHost may end before that hook has run: what is left is restored here.
public sealed class WorkerConfigRestore(ScriptRunner runner, IOptions<DevHubOptions> options)
{
    private const string Script = "hooks/Restore-WorkerConfig.ps1";
    private const string Prefix = "worker-config-";

    public async Task RestoreLeftoversAsync(ProjectStack stack, CancellationToken cancellationToken)
    {
        if (!Directory.Exists(stack.Project.StackDir))
            return;

        foreach (var file in Directory.GetFiles(stack.Project.StackDir, $"{Prefix}*.json"))
            await RestoreAsync(stack, Path.GetFileNameWithoutExtension(file)[Prefix.Length..], cancellationToken);
    }

    private async Task RestoreAsync(ProjectStack stack, string resource, CancellationToken cancellationToken)
    {
        var environment = new Dictionary<string, string>
        {
            ["LOCAL_STACK_DIR"] = stack.Project.StackDir,
            ["DEV_SECRETS_STORE_DIR"] = stack.Project.Directory,
            ["DEV_SECRETS_VALUES_DIR"] = options.Value.ValuesDir
        };
        var output = await runner.RunScriptAsync(Script, ["-Resource", resource], cancellationToken, environment);

        foreach (var line in output.Lines)
            stack.Tracker.AppendOutput(line);
    }
}
