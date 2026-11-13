using PowerLoom.Infrastructure.Backlog.Models;

namespace PowerLoom.Infrastructure.Backlog.Moving.Models;

// An item with the note path it belongs at.
public sealed record PlacedItem(MoveItem Item, string Note);
