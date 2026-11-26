using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Tasks.CloseItem;

// The question whether a flow's agent may call a worker is answered or dismissed only by a person on the item page: an agent that
// closed it would grant itself the permission. As for a fact proposal, the caller says who it acts for (FactProposalGuard); the
// real refusal of chats and agents is `personOnlyRefusal` in the TS command layer.
public static class WorkerApprovalGuard
{
    public static Problem? ProblemOf(LocalItem item, string? actor)
    {
        if (actor == FactProposalGuard.Person || !ItemData.Has(item.Data, ItemData.WorkerApprovalKey))
            return null;

        return Problem.Forbidden($"{item.Id} approves what a flow's agent may do: only a person answers it, on its page.");
    }
}
