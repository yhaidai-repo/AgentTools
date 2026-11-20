namespace PowerLoom.Domain.Tasks.Models;

// How an agent run ended its task: finished, put back for a provider's limit, held for a person, or one more failed attempt.
public enum TaskEndKind
{
    Done,
    Released,
    Blocked,
    Failed,
}
