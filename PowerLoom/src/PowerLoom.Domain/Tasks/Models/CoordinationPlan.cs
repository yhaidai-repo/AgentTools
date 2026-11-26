namespace PowerLoom.Domain.Tasks.Models;

// The task's checklist as one run saved it; a later save replaces it.
public sealed record CoordinationPlan(List<CoordinationPlanItem> Items, long RunId, DateTime UpdatedAt);
