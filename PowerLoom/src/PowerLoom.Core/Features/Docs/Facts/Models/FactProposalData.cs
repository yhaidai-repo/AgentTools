using PowerLoom.Infrastructure.VaultScan.Models;

namespace PowerLoom.Features.Docs.Facts.Models;

// A fact proposal in a question's `data.fact`: what is written to the project's facts register when the user accepts. `WrittenId`
// is the id of the fact once it is written, so an accept that is repeated closes the question without writing it again.
public sealed record FactProposalData(string Project, string Claim, string? CheckedIn, int? RecheckDays, RecordWorkContext? Context, string? WrittenId = null);
