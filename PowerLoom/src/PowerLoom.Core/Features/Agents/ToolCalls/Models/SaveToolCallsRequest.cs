namespace PowerLoom.Features.Agents.ToolCalls.Models;

// Every tool call of one run, sent once when the run's agent ended.
public sealed record SaveToolCallsRequest(string? Vault, string? AgentId, List<ToolCallEntry>? Calls);
