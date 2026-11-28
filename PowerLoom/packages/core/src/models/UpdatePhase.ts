// Where a self-update stands: the web only requests one; the host's updater (scripts/Update-PowerLoom.ps1) moves it on.
export type UpdatePhase = "idle" | "requested" | "updating" | "failed";
