using PowerLoom.Infrastructure.VaultScan.Models;

namespace PowerLoom.Features.Docs.Facts.Models;

// An agent or chat proposes a fact: the project key, the claim (one short line), where it was checked (a file, symbol or note) and
// the days until it is re-checked (the vault's period when left out). `Kind` is the register the proposer recommends (fact, known-issue
// or open-question; a fact when left out). `RunId` is the proposing agent run. The user decides.
public sealed record ProposeFactRequest(string Project, string Claim, string? CheckedIn = null, int? RecheckDays = null, RecordWorkContext? Context = null, long? RunId = null, string? Kind = null);
