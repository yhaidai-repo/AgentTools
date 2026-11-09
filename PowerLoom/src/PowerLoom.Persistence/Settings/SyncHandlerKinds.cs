namespace PowerLoom.Persistence.Settings;

// Which app handles a vault's sync (user decision 2026-11-09): Management keeps today's behaviour (the sync queues agent
// tasks), Flow gets the sync's events for the flows that listen to them. The ADO sync and the pull request sync are chosen
// separately.
public static class SyncHandlerKinds
{
    public const string Management = "management";

    public const string Flow = "flow";

    public const string Ado = "ado";

    public const string PullRequests = "pr";

    public static readonly IReadOnlyList<string> Handlers = [Management, Flow];

    public static bool IsHandler(string? handler) => handler is not null && Handlers.Contains(handler);
}
