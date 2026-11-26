namespace PowerLoom.Domain.Tasks.Models;

// What a task keeps for its runs besides their results: the checklist as last saved, and the decisions, oldest first.
public sealed record CoordinationRecord(int Revision, CoordinationPlan? Plan, List<CoordinationDecision> Decisions)
{
    public static CoordinationRecord Empty => new(0, null, []);
}
