namespace PowerLoom.Features.Agents.ToolCalls.Models;

// One call as the runner reports it: the tool's name and how it ended. Inputs are never sent.
public sealed record ToolCallEntry(string? Tool, bool Ok, int DurationMs, string? Error, DateTimeOffset? At);
