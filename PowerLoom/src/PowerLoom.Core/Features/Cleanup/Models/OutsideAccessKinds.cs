namespace PowerLoom.Features.Cleanup.Models;

// The `data_access` kinds of reads outside PowerLoom: they keep the long retention (user decision 2026-10-13), every
// other kind is a tool call of a run. The same list as OUTSIDE_KINDS in @powerloom/db.
public static class OutsideAccessKinds
{
    public static readonly string[] All = ["sql", "azure", "cosmos", "mongo", "serviceBus", "confluence", "localStack", "browser", "ado", "github", "googleDrive"];
}
