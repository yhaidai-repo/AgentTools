namespace PowerLoom.Features.Pbis.Notes.Models;

// One stage of an estimate: the agent's hours in it and the user's own.
public sealed record EstimateStage(string Stage, decimal AgentHours, decimal UserHours);
