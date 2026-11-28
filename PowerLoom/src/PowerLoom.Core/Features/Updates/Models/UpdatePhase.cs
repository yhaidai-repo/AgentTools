namespace PowerLoom.Features.Updates.Models;

// Where an update stands. The web only requests one; the host's updater (scripts/Update-PowerLoom.ps1) moves it on.
public enum UpdatePhase
{
    Idle,
    Requested,
    Updating,
    Failed,
}
