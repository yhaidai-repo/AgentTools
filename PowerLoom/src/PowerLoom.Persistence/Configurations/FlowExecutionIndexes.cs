namespace PowerLoom.Persistence.Configurations;

// The partial unique indexes that keep one active flow execution per PBI and per task target (user rule 2026-11-12). Active is
// every status but the finished ones, so the filter must list the same statuses as FlowStatuses' done, failed and cancelled.
public static class FlowExecutionIndexes
{
    public const string ActivePbi = "flow_execution_active_pbi_uidx";

    public const string ActiveItem = "flow_execution_active_item_uidx";

    public static readonly string[] Names = [ActivePbi, ActiveItem];

    public static string ActiveFilter(string column) => $"(({column} IS NOT NULL) AND (status <> ALL (ARRAY['done'::text, 'failed'::text, 'cancelled'::text])))";
}
