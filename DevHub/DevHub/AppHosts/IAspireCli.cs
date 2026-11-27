using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.AppHosts;

public interface IAspireCli
{
    Task<CliResult> RunAsync(IReadOnlyList<string> arguments, IReadOnlyDictionary<string, string> environment, TimeSpan timeout, CancellationToken cancellationToken);
}
