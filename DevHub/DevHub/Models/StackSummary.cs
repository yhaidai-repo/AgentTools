namespace DevSecrets.DevHub.Models;

// A project DevHub has a stack operation for (GET /stacks).
public sealed record StackSummary(string Project, StackPhase Phase, string? Owner, DateTimeOffset? ExpiresAt = null);
