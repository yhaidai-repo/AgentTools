using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Docs.Facts;

// Answering a proposal answers the proposals of its project that say the same, made before such a duplicate was refused: each one is
// closed with the same status and a resolution naming the answered one, and writes nothing. Only the answered proposal writes the record.
public sealed class FactProposalDuplicates(PowerLoomDbContext db)
{
    private const string Actor = "human";

    public async Task CloseSameAsAsync(LocalItem answered, ItemStatus status, string choice, CancellationToken cancellation)
    {
        var proposal = FactProposalItem.ProposalOf(answered.Data)!;
        var open = await OpenFactProposals.Of(db, answered.Vault, proposal.Project).ToListAsync(cancellation);

        foreach (var duplicate in open.Where(candidate => IsSameClaim(candidate, proposal.Claim)))
            await CloseAsync(duplicate, answered.Id, status, choice, cancellation);
    }

    private static bool IsSameClaim(LocalItem candidate, string claim) => FactProposalItem.ProposalOf(candidate.Data) is { } other && FactClaimMatch.IsSame(claim, other.Claim);

    private Task CloseAsync(LocalItem duplicate, string answeredId, ItemStatus status, string choice, CancellationToken cancellation)
    {
        duplicate.Resolution = $"Same as {answeredId}: {choice}.";
        duplicate.Data = FactProposalItem.WithDuplicateOf(duplicate.Data!, answeredId);

        return ItemStatusChange.SetAsync(db, duplicate, status, Actor, null, cancellation);
    }
}
