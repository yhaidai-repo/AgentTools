using PowerLoom.Common.Extensions;
using PowerLoom.Features.Status.Models;
using PowerLoom.Persistence.Runs;

namespace PowerLoom.Features.Status;

public static class SyncFailureRules
{
    private const string ConditionalAccessRefusal = "VS403463";
    private const string SignInHint = " Sign in to dev.azure.com in your browser (Authenticator), then press Sync now.";

    public static IEnumerable<Attention> Warnings(IEnumerable<SyncFailureStreak> streaks) => streaks.Select(Warning);

    private static Attention Warning(SyncFailureStreak streak)
    {
        var error = streak.Error ?? "No error was recorded.";
        var hint = error.Contains(ConditionalAccessRefusal) ? SignInHint : "";
        var message = $"Sync failing: {Label(streak.Stage)} of {streak.Vault} since {streak.Since:u}. {error.FirstLine()}{hint}";

        return new Attention(AttentionRules.SyncComponent, StateLevel.Degraded, message);
    }

    private static string Label(string stage) => stage == JobStages.PullRequests ? "Azure DevOps pull requests" : "Azure DevOps PBIs";
}
