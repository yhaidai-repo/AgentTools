using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Domain.Tasks;

// Gated dependencies (hand-off v1, user decision 2026-10-28): a task that depends on an item a hand-off gates starts only
// as the gate allows, unlike TaskDependencies' any-close release. `approve`: the review human task closed done with
// `approve` as its first answer; `answer`: an answered question or a done human task; a person's reject or cancel of it
// releases the task too, which then goes on without the answer (user decision 2026-12-08, P44). Anything else is a refusal the
// dispatcher blocks the task with, worded so the receiving agent and the person can act on it. A task whose agent reads
// the review itself (`data.readsReview`, the planning agent's implementation task, user decision 2026-10-29) also starts
// on a review that asked for changes: its agent hands the changes back to planning.
public static class HandoffGates
{
    private const string Approve = "approve";
    private const string Answer = "answer";
    private const string ReadsReview = "readsReview";
    private const string FirstAnswerHeading = "### 1.";
    private const string NextHeading = "\n### ";

    private static readonly string[] Answered = ["answered", "done"];
    private static readonly string[] Declined = ["dismissed", "cancelled"];
    private static readonly char[] DecisionWrapping = ['`', '"', '\'', '*', '.', '!', ' ', '\n', '\r', '\t'];

    public static async Task<List<string>> RefusalsAsync(PowerLoomDbContext db, LocalItem task, CancellationToken cancellation)
    {
        var dependencies = ItemData.StringsOf(task.Data, "dependsOn");

        if (dependencies.Count == 0)
            return [];

        var gated = await ClosedGatedAsync(db, dependencies.ToArray(), cancellation);
        var readsReview = ItemData.BoolOf(task.Data, ReadsReview) == true;

        return gated.Select(dependency => RefusalOf(dependency, readsReview)).OfType<string>().ToList();
    }

    // Only closed targets: an open one still holds the task as a plain dependency.
    private static Task<List<GatedDependency>> ClosedGatedAsync(PowerLoomDbContext db, string[] dependencies, CancellationToken cancellation) =>
        db.Database.SqlQuery<GatedDependency>($"""
            select h.to_item_id as "ItemId", h.gate as "Gate", i.status::text as "Status", i.resolution as "Resolution"
            from handoff h join local_item i on i.id = h.to_item_id
            where h.gate <> 'none' and h.status = 'closed' and h.to_item_id = any({dependencies})
            order by h.to_item_id
            """).ToListAsync(cancellation);

    public static string? RefusalOf(GatedDependency dependency, bool readsReview = false) => dependency.Gate switch
    {
        Approve => ApprovalRefusal(dependency, readsReview),
        Answer => AnswerRefusal(dependency),
        _ => null,
    };

    private static string? AnswerRefusal(GatedDependency dependency) =>
        Answered.Contains(dependency.Status) || Declined.Contains(dependency.Status) ? null : $"{dependency.ItemId} was {dependency.Status} without an answer";

    private static string? ApprovalRefusal(GatedDependency dependency, bool readsReview)
    {
        if (dependency.Status != "done")
            return $"{dependency.ItemId} was {dependency.Status}: the review never approved it";

        var decision = FirstAnswerOf(dependency.Resolution);

        if (string.IsNullOrEmpty(decision))
            return $"{dependency.ItemId} closed without a review decision";

        return IsApproval(decision) || readsReview ? null : $"{dependency.ItemId} asked for changes: {decision}";
    }

    // The review's step 1 answer, as FormAnswerText.Resolution writes it: `### 1. <label>`, a blank line, the answer.
    public static string FirstAnswerOf(string? resolution)
    {
        var start = resolution?.IndexOf(FirstAnswerHeading, StringComparison.Ordinal) ?? -1;

        if (start < 0)
            return "";

        var body = resolution![start..];
        var answerStart = body.IndexOf("\n\n", StringComparison.Ordinal);

        if (answerStart < 0)
            return "";

        var answer = body[(answerStart + 2)..];
        var end = answer.IndexOf(NextHeading, StringComparison.Ordinal);

        return (end < 0 ? answer : answer[..end]).Trim();
    }

    // The person answers the fixed `approve`, often as written in the step: in backticks or quotes, in a code block (core
    // fences an answer that looks like JSON), or with a full stop. Anything else around the word is a request for changes.
    public static bool IsApproval(string decision)
    {
        var word = decision.Trim(DecisionWrapping).ToLowerInvariant();

        return word is Approve or "approved" or "ok" or "okay" or "yes" or "lgtm";
    }
}
