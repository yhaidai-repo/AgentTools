using PowerLoom.Infrastructure.VaultScan.Models;

namespace PowerLoom.Features.Docs.Facts.Models;

// A fact proposal in a question's `data.fact`: what is written to the project's facts register when the user accepts. `WrittenId`
// is the id of the fact once it is written, so an accept that is repeated closes the question without writing it again. `Kind` is the register recommended; the
// user's choice decides where it is written, and a proposal stored without one is a fact. `DuplicateOf` is the proposal whose answer closed this one.
public sealed record FactProposalData(string Project, string Claim, string? CheckedIn, int? RecheckDays, RecordWorkContext? Context, string? WrittenId = null, string? Kind = null, string? WrittenPath = null, string? DuplicateOf = null);
