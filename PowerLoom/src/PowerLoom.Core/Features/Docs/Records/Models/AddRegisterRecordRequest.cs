using PowerLoom.Infrastructure.VaultScan.Models;

namespace PowerLoom.Features.Docs.Records.Models;

// A chat's record for a project's register: `Kind` is "questions" (open questions), "issues" (known issues) or "facts". A fact is
// the claim in `Title` (`Text` stays empty), where it was checked, and the days until it is re-checked (the vault's period when left out).
// A question or issue of one feature goes into a feature note instead: `Note` (its vault path) with its own id `Prefix` (e.g. FTQ).
public sealed record AddRegisterRecordRequest(string Project, string Kind, string Title, string Text, string[]? Default, string[]? Options, RecordWorkContext? Context = null, string? CheckedIn = null, int? RecheckDays = null, string? Note = null, string? Prefix = null);
