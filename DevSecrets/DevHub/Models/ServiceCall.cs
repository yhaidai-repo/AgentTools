namespace DevSecrets.DevHub.Models;

// A request about one service of a project's stack. Owner: who asks; none = a person at the console.
public sealed record ServiceCall(string Service, string? Project, string? Owner);
