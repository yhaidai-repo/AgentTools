namespace PowerLoom.Features.Status.Models;

// One thing the dashboard asks the user to look at; `Component` is the part of PowerLoom it concerns, `Links` the pages
// that show it.
public sealed record Attention(string Component, StateLevel Severity, string Message, IReadOnlyList<AttentionLink>? Links = null);
