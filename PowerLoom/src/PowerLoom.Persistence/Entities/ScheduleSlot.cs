namespace PowerLoom.Persistence.Entities;

// A slot of a vault's saved schedule: one stage part of a PBI, or of a task without one. Saving replaces the vault's slots.
public partial class ScheduleSlot
{
    public int Id { get; set; }

    public string Vault { get; set; } = null!;

    public int? PbiId { get; set; }

    public string? TaskId { get; set; }

    public string Stage { get; set; } = null!;

    // agent or user: whose time the slot takes.
    public string Kind { get; set; } = null!;

    public DateTime StartsAt { get; set; }

    public DateTime EndsAt { get; set; }

    // The start and end of the whole part when every duration takes its bound.
    public DateTime BoundStartsAt { get; set; }

    public DateTime BoundEndsAt { get; set; }

    public bool Locked { get; set; }

    public DateTime SavedAt { get; set; }

    public virtual Vault VaultNavigation { get; set; } = null!;

    public virtual WorkItem? Pbi { get; set; }

    public virtual LocalItem? Task { get; set; }
}
