namespace PowerLoom.Features.Docs.Facts.Models;

// What accepting a proposal wrote: the new fact's id and register note; no id when the answer was not an acceptance.
public sealed record WrittenFact(string? Id, string? Path)
{
    public static WrittenFact None { get; } = new(null, null);
}
