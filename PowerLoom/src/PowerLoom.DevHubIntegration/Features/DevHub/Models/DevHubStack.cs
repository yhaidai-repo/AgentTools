namespace PowerLoom.DevHubIntegration.Features.DevHub.Models;

// A stack DevHub runs or starts for one of its projects (DevHub's GET /stacks): its phase, who started it and when it stops by itself.
public sealed record DevHubStack(string Project, string Phase, string? Owner, DateTimeOffset? ExpiresAt);
