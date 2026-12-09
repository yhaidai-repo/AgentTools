using PowerLoom.Features.Status.Models;

namespace PowerLoom.Features.Status;

// What the dashboard asks the user to look at: the rules planned as alerts (the monitoring design), computed from the
// status instead. Each names the component it concerns.
public static class AttentionRules
{
    public const string DatabaseComponent = "database";
    public const string TickerComponent = "schedule-ticker";
    public const string RunnerComponent = "agent-runner";
    public const string MessagingComponent = "messaging";
    public const string SyncComponent = "ado-sync";
    public const string BudgetComponent = "budget";
    public const string RunsComponent = "agent-runs";
    public const string ReplacedEditsComponent = "replaced-edits";

    private const decimal BudgetWarningShare = 0.8m;

    public static List<Attention> Evaluate(ComponentState database, TickerStatus ticker, RunnerStatus runner, MessagingStatus messaging, List<RunInProgress> runs, BudgetStatus budget)
    {
        var attention = new List<Attention>();

        if (database.State != StateLevel.Ok)
            attention.Add(new Attention(DatabaseComponent, StateLevel.Failed, $"Database: {database.Detail}"));

        if (ticker.State != StateLevel.Ok)
            attention.Add(new Attention(TickerComponent, ticker.State, ticker.LastTickAt is null ? "The schedule ticker hasn't ticked since the start." : $"The schedule ticker is silent since {ticker.LastTickAt:u}."));

        if (!runner.Reachable)
            attention.Add(new Attention(RunnerComponent, StateLevel.Degraded, $"The agent-runner doesn't answer: {runner.Detail}"));

        if (messaging.DeadLetters > 0)
            attention.Add(new Attention(MessagingComponent, StateLevel.Degraded, $"{messaging.DeadLetters} dead letter(s) ({messaging.DeadLettersLast24h} in the last 24 h)."));

        attention.AddRange(runs.Where(run => run.Stuck).Select(run => new Attention(RunsComponent, StateLevel.Degraded, $"{run.TaskId} ({run.AgentId}) is in progress since {run.Since:u}, past its timeout.")));
        attention.AddRange(BudgetWarnings(budget));

        return attention;
    }

    private static IEnumerable<Attention> BudgetWarnings(BudgetStatus budget)
    {
        if (budget.DailyLimitUsd > 0 && budget.SpentTodayUsd >= budget.DailyLimitUsd * BudgetWarningShare)
            yield return new Attention(BudgetComponent, StateLevel.Degraded, $"Today's spend is {budget.SpentTodayUsd:0.00} USD of the daily {budget.DailyLimitUsd:0.00} USD.");

        foreach (var agent in budget.Agents.Where(agent => agent.DailyLimitUsd > 0 && agent.SpentTodayUsd >= agent.DailyLimitUsd * BudgetWarningShare))
            yield return new Attention(BudgetComponent, StateLevel.Degraded, $"{agent.AgentId} spent {agent.SpentTodayUsd:0.00} USD of its daily {agent.DailyLimitUsd:0.00} USD.");
    }
}
