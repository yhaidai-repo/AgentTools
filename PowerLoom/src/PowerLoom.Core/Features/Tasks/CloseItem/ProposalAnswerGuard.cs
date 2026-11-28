using PowerLoom.Contracts;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Tasks.CloseItem;

// As for a fact proposal (FactProposalGuard): a module's proposal is answered or dismissed only by a person on the item page.
public static class ProposalAnswerGuard
{
    public static Problem? ProblemOf(LocalItem item, IProposalAnswer? proposal, string? actor)
    {
        if (proposal is null || actor == FactProposalGuard.Person)
            return null;

        return Problem.Forbidden($"{item.Id} is a proposal for the user: only a person answers it, on its page.");
    }
}
