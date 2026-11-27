using DevSecrets.DevHub.Models;
using Microsoft.Extensions.Options;

namespace DevSecrets.DevHub.Sources;

// Where a stack's files live. The default project's is the scripts' LOCAL_STACK_DIR, else <values>/stack; every other
// project has its own below it. Imported sources go below a stack's folder.
public sealed class StackFolders
{
    private readonly Func<string> _stackDir;

    public StackFolders(IOptions<DevHubOptions> options)
    {
        _stackDir = () => Environment.GetEnvironmentVariable("LOCAL_STACK_DIR") is { Length: > 0 } dir ? dir : Path.Combine(options.Value.ValuesDir, "stack");
    }

    private StackFolders(string stackDir)
    {
        _stackDir = () => stackDir;
    }

    public static StackFolders At(string stackDir) => new(stackDir);

    public string StackDir => _stackDir();

    public string SourcesDir => Path.Combine(StackDir, "sources");

    // An empty folder git is told to look for hooks in, so none ever runs.
    public string NoHooksDir => Path.Combine(SourcesDir, ".no-hooks");
}
