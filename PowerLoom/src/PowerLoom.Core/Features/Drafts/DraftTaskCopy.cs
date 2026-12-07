using System.Text.RegularExpressions;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;

namespace PowerLoom.Features.Drafts;

// The docs task a flow run makes for a new draft, in the shape the tech-writer reads: the draft is named in the task's data (`draft`, `path`,
// `project`, `target`, `source`, `captured`) and its body, one draft per task, with no PBI.
public static partial class DraftTaskCopy
{
    private const int TitleMax = 120;

    public static TaskCopy Of(SyncTriggerDraft draft)
    {
        var data = DraftTasks.DataOf(draft.Name, draft.Path, draft.Project, draft.Target, draft.Source, draft.Captured, draft.Key);

        return new TaskCopy(TitleOf(draft), draft.Name, null, [], FlowTaskData.CreatedBy, data);
    }

    private static string TitleOf(SyncTriggerDraft draft)
    {
        var title = $"Merge \"{ReadableTitleOf(draft)}\"";

        return title[..Math.Min(title.Length, TitleMax)];
    }

    // Draft notes often title themselves "Draft: …" or "… (draft)"; the task title leaves that out.
    private static string ReadableTitleOf(SyncTriggerDraft draft)
    {
        var raw = string.IsNullOrWhiteSpace(draft.Title) ? draft.Name : draft.Title;
        var title = DraftSuffix().Replace(DraftPrefix().Replace(raw, ""), "");

        return title.Length > 0 ? title : draft.Name;
    }

    [GeneratedRegex(@"^draft:\s*", RegexOptions.IgnoreCase)]
    private static partial Regex DraftPrefix();

    [GeneratedRegex(@"\s*\(draft\)$", RegexOptions.IgnoreCase)]
    private static partial Regex DraftSuffix();
}
