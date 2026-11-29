using System.Text.RegularExpressions;
using PowerLoom.Infrastructure.AgentConfig.Models;

namespace PowerLoom.Api.Tests.Agents;

// The backend ends a failed runner job's task with the same default the runner uses; this keeps the two equal.
public sealed partial class MaxFailuresDefaultTests
{
    private const string RunnerFile = "PowerLoom/packages/agents/src/tasks/maxFailuresFor.ts";

    [Fact]
    public void The_default_max_failures_is_the_runners()
    {
        var declared = DefaultMaxFailures().Match(File.ReadAllText(RunnerPath()));

        Assert.True(declared.Success);
        Assert.Equal(AgentSummaryDefaults.MaxFailures, int.Parse(declared.Groups["value"].Value));
    }

    private static string RunnerPath()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);

        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, RunnerFile)))
        {
            directory = directory.Parent;
        }

        Assert.NotNull(directory);

        return Path.Combine(directory.FullName, RunnerFile);
    }

    [GeneratedRegex(@"DEFAULT_MAX_FAILURES = (?<value>\d+);")]
    private static partial Regex DefaultMaxFailures();
}
