using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Flows.Coordinator.Models;

namespace PowerLoom.Features.Flows.Coordinator;

// No loop runs unbounded (user decision 2026-11-26). What the Coordinator did in a person's place is counted from the decisions its
// execution's entry task recorded for it (CoordinationDecision.Resolved), which belong to that execution alone (a claim by another one drops
// them). A cap that is reached refuses the action with the reason, and the item waits for a person. The runs the wake-up starts are
// counted from what the dispatcher notes when it claims the entry (CoordinatorWake), so they are bounded whatever a run does.
public static class CoordinatorCaps
{
    // Answers and dismissals in one execution: an execution that raises more is producing questions instead of work, and a person
    // should look at it.
    public const int MaxResolutionsPerExecution = 20;

    // Answers to what one task raised: a worker that still asks after this many answers is asking the same thing again; its task is
    // then blocked so it can't ask on (CoordinatorResolution).
    public const int MaxAnswersPerRaisingTask = 5;

    // Approvals of a worker's hand-off to the next node in one execution: a flow that keeps handing work between its nodes is going round,
    // and a person should look at it.
    public const int MaxHandOffApprovalsPerExecution = 10;

    // Re-runs of one task: a task that ends blocked this often will not finish by running it again.
    public const int MaxRerunsPerTask = 3;

    // Runs one open item wakes the entry for: the first and two retries after a run that did not finish with it (it failed, was stopped,
    // or never took its list). More attempts would pay for the same failure; the item then waits for a person.
    public const int MaxWakesPerItem = 3;

    // Wake-ups of the entry in one execution, whatever its runs did: the end of runs that raise something new each time. Above the
    // answers and dismissals an execution may make, with room for re-runs and retries.
    public const int MaxWakesPerExecution = 30;

    // A wake-up noted at the run that is still the latest has had no run yet, so it counts for nothing.
    public static bool HasWakeLeft(IReadOnlyList<long> wakes, long latestRun, int most) => wakes.Count(wake => wake != latestRun) < most;

    public static string ItemsWaitReason(IReadOnlyList<string> itemIds, string entryTaskId)
    {
        return $"Waiting for you: {string.Join(", ", itemIds)}. The Coordinator was started {MaxWakesPerItem} times for each and no run finished with it: answer or close it, or Continue {entryTaskId} to let the Coordinator try again.";
    }

    public static string ExecutionWaitsReason(string entryTaskId)
    {
        return $"The Coordinator was started {MaxWakesPerExecution} times for open items in this flow execution, the most it allows: what is still open waits for you. Continue {entryTaskId} to let it try again.";
    }

    public static Problem? ProblemOf(CoordinationRecord record, string action, string raisedBy)
    {
        var done = ResolvedOf(record);

        return action switch
        {
            CoordinatorActions.Rerun => RerunProblem(done, raisedBy),
            CoordinatorActions.Approve => ApprovalProblem(done),
            _ => ResolutionProblem(done, action, raisedBy),
        };
    }

    /// <summary>True when the refused action is an answer to a task that keeps asking: that task is blocked as well.</summary>
    public static bool EndsTheRaisingTask(CoordinationRecord record, string action, string raisedBy)
    {
        return action == CoordinatorActions.Answer && AnswersTo(ResolvedOf(record), raisedBy) >= MaxAnswersPerRaisingTask;
    }

    private static List<CoordinatorAction> ResolvedOf(CoordinationRecord record) => record.Decisions.Select(decision => decision.Resolved).OfType<CoordinatorAction>().ToList();

    private static Problem? RerunProblem(List<CoordinatorAction> done, string taskId)
    {
        var reruns = done.Count(action => action.Action == CoordinatorActions.Rerun && action.ItemId == taskId);

        return reruns < MaxRerunsPerTask ? null : Problem.Conflict($"You have continued {taskId} {MaxRerunsPerTask} times, the most per task: it stays blocked for a person. Say so in your result.");
    }

    private static Problem? ApprovalProblem(List<CoordinatorAction> done)
    {
        var approved = done.Count(action => action.Action == CoordinatorActions.Approve);

        return approved < MaxHandOffApprovalsPerExecution ? null : Problem.Conflict($"You have approved {MaxHandOffApprovalsPerExecution} hand-offs in this flow execution, the most it allows: the work is going round, so what is still held waits for a person. Say so in your result.");
    }

    private static Problem? ResolutionProblem(List<CoordinatorAction> done, string action, string raisedBy)
    {
        if (done.Count(resolved => resolved.Action is CoordinatorActions.Answer or CoordinatorActions.Dismiss) >= MaxResolutionsPerExecution)
            return Problem.Conflict($"You have answered or dismissed {MaxResolutionsPerExecution} items in this flow execution, the most it allows: what is still open waits for a person. Say so in your result.");

        if (action == CoordinatorActions.Answer && AnswersTo(done, raisedBy) >= MaxAnswersPerRaisingTask)
            return Problem.Conflict($"You have answered {MaxAnswersPerRaisingTask} items {raisedBy} raised, the most per task: it keeps asking, so it is blocked for a person and asks no more. Say so in your result.");

        return null;
    }

    private static int AnswersTo(List<CoordinatorAction> done, string raisedBy) => done.Count(action => action.Action == CoordinatorActions.Answer && action.RaisedBy == raisedBy);
}
