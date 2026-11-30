namespace PowerLoom.Features.Updates.Models;

// An app or option the release has that this install was never asked about (user decision 2026-12-01): its name as install.ps1
// knows it, the title the popup shows, and its kind (app, option or host).
public sealed record InstallChoice(string Name, string Title, string Kind);
