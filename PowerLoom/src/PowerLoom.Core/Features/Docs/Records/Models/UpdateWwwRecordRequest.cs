using PowerLoom.Infrastructure.VaultScan.Models;

namespace PowerLoom.Features.Docs.Records.Models;

// A change to a logged What-went-wrong record (`Id` WWW-nnn): only the fields given change; `Status` is "open" or "resolved".
public sealed record UpdateWwwRecordRequest(string Id, string? Status = null, string? Resolution = null, string? PreventiveAction = null, string? AppliedAt = null, RecordWorkContext? Context = null);
