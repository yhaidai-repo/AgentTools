using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Tasks.CloseItem;

// A proposal of a module Core doesn't reference: the close endpoint lets only a person answer an item one of these is for, and its
// answer wraps the close.
public interface IProposalAnswer
{
    bool IsFor(LocalItem item);

    Task<Outcome<ItemStatus>> CloseAsync(LocalItem item, CloseItemRequest request, Func<Task<Outcome<ItemStatus>>> close, CancellationToken cancellation);
}
