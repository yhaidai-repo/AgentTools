namespace PowerLoom.Features.Updates.Models;

// An app or option the release offers (user decision 2026-12-01): its name as install.ps1 knows it, the title the popup shows,
// its kind (app, option or host), and whether the install already has it, which starts its box ticked. An updater that does
// not send the flag means a choice the install lacks.
public sealed record InstallChoice(string Name, string Title, string Kind, bool Installed = false);
