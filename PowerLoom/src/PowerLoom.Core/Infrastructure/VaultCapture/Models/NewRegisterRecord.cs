using PowerLoom.Infrastructure.VaultScan.Models;

namespace PowerLoom.Infrastructure.VaultCapture.Models;

// A record for a project's register: `Kind` is "questions" (open questions), "issues" (known issues) or "facts". A fact is the
// claim in `Title` (no text), the place it was checked in, the day it is recorded (`Date`) and the day of its next re-check, both
// `yyyy-MM-dd` from the same clock reading: VaultCapture takes them as they come.
// `Note` and `Prefix`: a feature note that takes the question or issue under its own ids.
public sealed record NewRegisterRecord(string Project, string Kind, string Title, string Text, string[] Default, string[] Options, RecordWorkContext? Context = null, string? CheckedIn = null, string? RecheckAfter = null, string? Date = null, string? Note = null, string? Prefix = null);
