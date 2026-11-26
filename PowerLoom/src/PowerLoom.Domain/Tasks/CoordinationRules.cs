using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks.Models;

namespace PowerLoom.Domain.Tasks;

// What may be kept with a task (packages/core COORDINATION_LIMITS tells the agent the same): the whole record is read into the
// first message of every later run of the task, so its sizes and counts are capped.
public static class CoordinationRules
{
    public const int MaxDecisions = 40;
    public const int MaxWhatLength = 300;
    public const int MaxWhyLength = 600;
    public const int MaxPlanItems = 30;
    public const int MaxPlanItemLength = 200;

    private static readonly string[] PlanStates = ["pending", "in-progress", "done", "blocked"];

    // A recorded decision is durable: a full log refuses the next one instead of dropping an earlier one. What the Coordinator resolved in a
    // person's place is not counted here: its own caps bound it (CoordinatorCaps), and a full log must not stop an Auto execution.
    public static Outcome<CoordinationRecord> WithDecision(CoordinationRecord record, CoordinationDecision decision)
    {
        var countProblem = decision.Resolved is null ? DecisionCountProblem(record) : null;
        var problem = TextProblem("what", decision.What, MaxWhatLength) ?? TextProblem("why", decision.Why, MaxWhyLength) ?? countProblem;

        return problem is null
            ? Outcome<CoordinationRecord>.Success(record with { Decisions = [.. record.Decisions, decision] })
            : Outcome<CoordinationRecord>.Failure(problem);
    }

    public static Outcome<CoordinationRecord> WithPlan(CoordinationRecord record, CoordinationPlan plan)
    {
        var problem = PlanCountProblem(plan) ?? plan.Items.Select(PlanItemProblem).FirstOrDefault(found => found is not null);

        return problem is null
            ? Outcome<CoordinationRecord>.Success(record with { Plan = plan })
            : Outcome<CoordinationRecord>.Failure(problem);
    }

    private static Problem? DecisionCountProblem(CoordinationRecord record)
    {
        return record.Decisions.Count(decision => decision.Resolved is null) < MaxDecisions ? null : Problem.Conflict($"The task already keeps {MaxDecisions} decisions, the most it may: put further ones in your result.");
    }

    private static Problem? PlanCountProblem(CoordinationPlan plan)
    {
        return plan.Items.Count <= MaxPlanItems ? null : Problem.Invalid($"A checklist has at most {MaxPlanItems} items.");
    }

    private static Problem? PlanItemProblem(CoordinationPlanItem item)
    {
        return TextProblem("item", item.Item, MaxPlanItemLength) ?? StateProblem(item.State);
    }

    private static Problem? StateProblem(string state)
    {
        return PlanStates.Contains(state) ? null : Problem.Invalid($"state: one of {string.Join(", ", PlanStates)}.");
    }

    private static Problem? TextProblem(string field, string text, int max)
    {
        if (string.IsNullOrWhiteSpace(text))
            return Problem.Invalid($"{field}: say something.");

        return text.Length <= max ? null : Problem.Invalid($"{field}: at most {max} characters.");
    }
}
