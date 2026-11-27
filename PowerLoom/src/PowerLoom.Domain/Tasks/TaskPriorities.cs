using PowerLoom.Contracts;

namespace PowerLoom.Domain.Tasks;

// A task's own priority (user decision 2026-11-27): 1 is the highest; a task without one is started after those with one.
public static class TaskPriorities
{
    public const int Highest = 1;
    public const int Lowest = 5;

    public static Problem? ProblemOf(int? priority)
    {
        return priority is < Highest or > Lowest ? Problem.Invalid($"Priority: {Highest} (highest) to {Lowest}, or none.") : null;
    }
}
