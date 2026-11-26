using PowerLoom.Features.Reviews.FixTask.Models;

namespace PowerLoom.Features.Reviews.FixTask;

// How much one fix task takes: the run reads every comment of the task in full in its first message, so the task takes the open comments, in
// file and line order, only while their costs fit about Characters. A comment costs its issue and answer counted up to TextCap characters each,
// plus PerComment (the run's block cuts them at the same TextCap: keep fixBlock.ts, FIX_TEXT_CAP, in step); the database counts them
// (ReviewFixPlans.CandidatesAsync), so no text is loaded here. The comments that don't fit stay open with no fix task, and the next
// "Fix all in a task" call takes them. A linked work item costs its title, description and acceptance criteria the same way. Either costs at most
// 3 * TextCap + PerComment, far under Characters, so a task always takes one.
public static class ReviewFixBudget
{
    public const int Characters = 60_000;
    public const int TextCap = 3_000;
    public const int PerComment = 200;

    public static ReviewFixTaken Take(IReadOnlyList<ReviewFixCandidate> candidates)
    {
        var spent = 0;
        var running = candidates.Select(candidate => spent += candidate.Cost).ToList();
        var count = running.Count(total => total <= Characters);

        return new ReviewFixTaken(candidates.Take(count).ToList(), candidates.Skip(count).ToList());
    }
}
