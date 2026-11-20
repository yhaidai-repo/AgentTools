using System.Text.Json;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Sources;

// The command line of Start-LocalStack.ps1 for a start request.
public static class StartArguments
{
    public static List<string> Build(StartStackRequest request, IReadOnlyList<ImportedSource> sources)
    {
        var arguments = new List<string> { "-Services", string.Join(',', request.Services) };

        if (request.StrictBranch) arguments.Add("-StrictBranch");
        if (!string.IsNullOrEmpty(request.Branch))
            arguments.AddRange(["-Branch", request.Branch]);

        if (!string.IsNullOrEmpty(request.Environment))
            arguments.AddRange(["-Values", request.Environment]);

        if (request.Config is { Count: > 0 })
            arguments.AddRange(["-Config", JsonSerializer.Serialize(request.Config)]);

        if (sources.Count > 0)
            arguments.AddRange(["-Repo", string.Join(',', sources.Select(source => $"{source.Repo}={source.Path}"))]);

        return arguments;
    }
}
