namespace PowerLoom.Features.Agents.RunOutputs.Models;

// The whole checklist: it replaces the one the task keeps, and an empty one clears it.
public sealed record CoordinationPlanOutput(List<CoordinationPlanItemOutput> Items);
