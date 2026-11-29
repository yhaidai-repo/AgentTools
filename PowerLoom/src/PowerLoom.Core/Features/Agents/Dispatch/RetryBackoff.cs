using System.Linq.Expressions;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Agents.Dispatch;

// A task with failed attempts waits before the dispatch hands it out again, longer each time, so a short outage (a git fetch
// that fails) doesn't use up its attempts in seconds. It is a filter of the dispatch itself: a schedule or a flow's advance
// would otherwise start it before the saga's delayed re-dispatch. A person's run doesn't wait.
public static class RetryBackoff
{
    private static readonly TimeSpan AfterFirst = TimeSpan.FromSeconds(30);
    private static readonly TimeSpan AfterSecond = TimeSpan.FromMinutes(2);
    private static readonly TimeSpan AfterMore = TimeSpan.FromMinutes(10);

    public static TimeSpan DelayAfter(int attempts)
    {
        return attempts switch
        {
            1 => AfterFirst,
            2 => AfterSecond,
            _ => AfterMore,
        };
    }

    public static Expression<Func<LocalItem, bool>> IsDue(DateTime now)
    {
        var firstDue = now - AfterFirst;
        var secondDue = now - AfterSecond;
        var moreDue = now - AfterMore;

        return task => task.Attempts == 0
            || (task.Attempts == 1 && task.UpdatedAt <= firstDue)
            || (task.Attempts == 2 && task.UpdatedAt <= secondDue)
            || task.UpdatedAt <= moreDue;
    }
}
