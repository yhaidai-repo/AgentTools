namespace DevSecrets.DevHub.Models;

// POST /stack/services/{service}/switch: point one dependency of a service at another target (e.g. local or dev).
public sealed record SwitchRequest(string Dependency, string Target, string? Owner = null, string? Project = null);
