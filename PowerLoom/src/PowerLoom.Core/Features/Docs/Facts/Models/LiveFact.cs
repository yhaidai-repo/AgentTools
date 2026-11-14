using PowerLoom.Infrastructure.VaultScan.Models;

namespace PowerLoom.Features.Docs.Facts.Models;

// A fact that is Current or Stale in its register note, with the note's text as it was read.
public sealed record LiveFact(string Text, MaintenanceRecord Record);
