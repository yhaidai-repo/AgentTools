using System.Text.Json;

namespace PowerLoom.Domain.Tasks;

// Reads values the agent-runner stores in an item's `data` (jsonb), e.g. `rerunAfter`, `dependsOn`, `blocking`.
public static class ItemData
{
    // A fact proposal question carries the proposed fact under this key of its data (FactProposalItem).
    public const string FactProposalKey = "fact";

    // The question that asks a person whether a flow's agent may call a worker carries what it approves under this key of its data
    // (packages/core WorkerApprovalMark).
    public const string WorkerApprovalKey = "workerApproval";

    // The question that holds a worker's hand-off to another node of an orchestrated flow carries the hand-off under this key of its data
    // (packages/core WorkerHandOffMark; HandOffStarts): the Coordinator on Auto, or a person on Ask, approves it before the next node starts.
    public const string WorkerHandOffKey = "workerHandOff";

    // The question that asks a person whether one call of a user action that needs their yes may run carries what it approves under this
    // key of its data (packages/core ActionApprovalMark).
    public const string ActionApprovalKey = "actionApproval";

    // The keys of the questions that ask a person's permission for what an agent or a chat wants to do: whoever asked can't answer them.
    public static readonly IReadOnlyList<string> PermissionKeys = [WorkerApprovalKey, WorkerHandOffKey, ActionApprovalKey];

    // A question only the user answers carries this key of its data (hand_off's user_decides, e.g. behaviour the user sees that no
    // source decides).
    public const string UserDecidesKey = "userDecides";

    // On a task: how many of its runs in a row ended partial with nothing to wait for, and the last of them (TaskSettling writes
    // it, a person's re-run drops it).
    public const string PartialResultsKey = "partialResults";

    // The question that asks a person what to do with a task's partial result carries this key (PartialResultAnswers).
    public const string PartialResultKey = "partialResult";

    // The checklist and decisions a task keeps for its later runs (CoordinationData).
    public const string CoordinationKey = "coordination";

    // On a task: the items a person took off what it waits for (Remove dependency); no PBI-wide check holds it for them again.
    public const string WaivedItemsKey = "waivedItems";

    // The run of an Auto orchestrated flow's Coordinator that was shown this open item (CoordinatorItems): while that run goes, and once it
    // succeeded, the item wakes the entry no more, so one it leaves for a person can't start it again and again. A re-run drops it
    // (CoordinatorMarks).
    public const string CoordinatorSeenKey = "coordinatorSeen";

    // On an open item: the entry's latest run (usage-limit stops left out) at each dispatch that woke the entry for it; each one a later
    // run followed counts against the item's cap (CoordinatorCaps).
    public const string CoordinatorWakesKey = "coordinatorWakes";

    // On the entry's task: its latest run at each dispatch that woke it, which counts against the execution's cap in the same way.
    public const string CoordinatorEntryWakesKey = "coordinatorEntryWakes";

    // Who made the task (TaskCreation writes it, a flow's first task too): a person (the task form, Create and run), a schedule's
    // tick, an agent or chat (task_create), or the flow engine. Only a person's tasks are ones a person started.
    public const string CreatedBy = "createdBy";
    public const string CreatedByUser = "user";
    public const string CreatedBySchedule = "schedule";
    public const string CreatedByAgent = "agent";
    public const string ScheduleId = "scheduleId";

    public static bool Has(string? data, string property)
    {
        if (data is null)
            return false;

        using var document = JsonDocument.Parse(data);

        return document.RootElement.TryGetProperty(property, out var value) && value.ValueKind != JsonValueKind.Null;
    }

    // A column that is a JSON list of strings itself, e.g. held_by.
    public static List<string> StringsOfList(string? json) => json is null ? [] : JsonSerializer.Deserialize<List<string>>(json) ?? [];

    public static bool AsksPermission(string? data) => PermissionKeys.Any(key => Has(data, key));

    public static bool? BoolOf(string? data, string property)
    {
        if (data is null)
            return null;

        using var document = JsonDocument.Parse(data);

        if (!document.RootElement.TryGetProperty(property, out var value))
            return null;

        return value.ValueKind switch
        {
            JsonValueKind.True => true,
            JsonValueKind.False => false,
            _ => null,
        };
    }

    public static string? StringOf(string? data, string property)
    {
        if (data is null)
            return null;

        using var document = JsonDocument.Parse(data);

        return document.RootElement.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
    }

    public static int? IntOf(string? data, string property)
    {
        if (data is null)
            return null;

        using var document = JsonDocument.Parse(data);

        return document.RootElement.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var number) ? number : null;
    }

    public static List<long> LongsOf(string? data, string property)
    {
        if (data is null)
            return [];

        using var document = JsonDocument.Parse(data);

        if (!document.RootElement.TryGetProperty(property, out var values) || values.ValueKind != JsonValueKind.Array)
            return [];

        return values.EnumerateArray().Where(value => value.ValueKind == JsonValueKind.Number).Select(value => value.GetInt64()).ToList();
    }

    public static List<string> StringsOf(string? data, string property)
    {
        if (data is null)
            return [];

        using var document = JsonDocument.Parse(data);

        if (!document.RootElement.TryGetProperty(property, out var values) || values.ValueKind != JsonValueKind.Array)
            return [];

        return values.EnumerateArray().Where(value => value.ValueKind == JsonValueKind.String).Select(value => value.GetString()!).ToList();
    }
}
