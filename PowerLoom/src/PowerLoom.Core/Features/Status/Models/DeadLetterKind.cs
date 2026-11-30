namespace PowerLoom.Features.Status.Models;

// How many dead letters share one cause: their exception type, the message that failed, and the saga the exception names (null when it names none).
public sealed record DeadLetterKind(string MessageType, string? ExceptionType, string? Saga, int Count);
