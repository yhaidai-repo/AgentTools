using DevSecrets.DevHub.Models;
using Microsoft.Extensions.Options;

namespace DevSecrets.DevHub.Sources;

// Where the stack's files live: the scripts' LOCAL_STACK_DIR, else <values>/stack. Imported sources go below it.
public sealed class StackFolders(IOptions<DevHubOptions> options)
{
    public string StackDir => Environment.GetEnvironmentVariable("LOCAL_STACK_DIR") is { Length: > 0 } dir ? dir : Path.Combine(options.Value.ValuesDir, "stack");

    public string SourcesDir => Path.Combine(StackDir, "sources");

    // An empty folder git is told to look for hooks in, so none ever runs.
    public string NoHooksDir => Path.Combine(SourcesDir, ".no-hooks");
}
