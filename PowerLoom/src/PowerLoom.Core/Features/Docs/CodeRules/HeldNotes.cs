namespace PowerLoom.Features.Docs.CodeRules;

// The lock files of the notes one change holds; they are all released together.
public sealed class HeldNotes : IDisposable
{
    private readonly List<IDisposable> held = [];

    public void Add(IDisposable note) => held.Add(note);

    public void Dispose() => held.ForEach(note => note.Dispose());
}
