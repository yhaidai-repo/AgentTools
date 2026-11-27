namespace PowerLoom.Persistence.Entities;

// Every save that changed a vault's schedule, with who saved it and the calibration ratios it was computed with.
public partial class ScheduleSave
{
    public int Id { get; set; }

    public string Vault { get; set; } = null!;

    public DateTime SavedAt { get; set; }

    public string Actor { get; set; } = null!;

    // Null for a save outside a run, or once the run is deleted.
    public long? RunId { get; set; }

    // jsonb: the stage and user ratios.
    public string Ratios { get; set; } = null!;

    public virtual Vault VaultNavigation { get; set; } = null!;

    public virtual AgentRun? Run { get; set; }
}
