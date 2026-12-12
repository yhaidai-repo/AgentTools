using PowerLoom.Contracts;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Docs.Facts;

// A fact proposal is closed (any choice, Reject and a dismissal too) only by a person on the item page: every caller of the close
// endpoint shares the service token, so the caller says who it acts for (`X-PowerLoom-Actor`) and a missing or other actor is refused.
// The endpoint passes the header through PersonActors, which accepts "human" only with the person token; the real refusal of chats and agents is `personOnlyRefusal` in the TS command layer.
public static class FactProposalGuard
{
    public const string ActorHeader = "X-PowerLoom-Actor";
    public const string Person = "human";

    public static Problem? ProblemOf(LocalItem item, string? actor)
    {
        if (FactProposalItem.ProposalOf(item.Data) is null || actor == Person)
            return null;

        return Problem.Forbidden($"{item.Id} is a proposal for the user: only a person answers it, on its page. In a chat, add the record with register_add after the user's yes in that chat.");
    }
}
