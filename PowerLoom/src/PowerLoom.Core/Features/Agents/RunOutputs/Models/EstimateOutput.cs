using PowerLoom.Features.Pbis.Notes.Models;

namespace PowerLoom.Features.Agents.RunOutputs.Models;

// A task with a PBI estimates the PBI; one without estimates the task.
public sealed record EstimateOutput(int? PbiId, string TaskId, string Agent, decimal HumanHours, decimal? AgentHours, short? Complexity, string? Confidence, string Basis, decimal? UserHours, EstimateStage[]? Stages);
