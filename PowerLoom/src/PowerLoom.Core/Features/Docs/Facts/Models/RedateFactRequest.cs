namespace PowerLoom.Features.Docs.Facts.Models;

// The vault review re-dates a fact that still holds: the register note, the fact id and the new period in days (the vault's when left out).
public sealed record RedateFactRequest(string Path, string Id, int? RecheckDays = null);
