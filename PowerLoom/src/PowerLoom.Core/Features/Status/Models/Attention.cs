namespace PowerLoom.Features.Status.Models;

// One thing the dashboard asks the user to look at; `Component` is the part of PowerLoom it concerns.
public sealed record Attention(string Component, StateLevel Severity, string Message);
