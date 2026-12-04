using PowerLoom.Features.Docs.TestCases.Models;

namespace PowerLoom.Features.Docs.TestCases;

// The feature notes of one repo's test cases, read under the repo's id lock, as a change edits them: each edit sees the ones before it, and
// only the notes whose text changed are written back.
public sealed class TestCaseNoteSet(string key, IReadOnlyDictionary<string, string> notes)
{
    private readonly Dictionary<string, string> _texts = new(notes, StringComparer.Ordinal);

    public string Key { get; } = key;

    public string? TextOf(string path) => _texts.GetValueOrDefault(path);

    public void Set(string path, string text) => _texts[path] = text;

    public IEnumerable<LocatedTestCase> Cases() => _texts.SelectMany(note => TestCaseParser.Parse(note.Value).Select(record => new LocatedTestCase(note.Key, record)));

    public IEnumerable<LocatedTestCase> CasesIn(string path) => Cases().Where(found => found.Path == path);

    public LocatedTestCase? Find(string id) => Cases().FirstOrDefault(found => found.Record.Id == id);

    public LocatedTestCase? FindByIdentity(string identity) => Cases().FirstOrDefault(found => found.Record.Identity == identity);

    // Ids are numbered per repo across all its features and never reused.
    public string NextId() => $"CASE-{Cases().Select(found => TestCaseParser.NumberOf(found.Record.Id)).DefaultIfEmpty(0).Max() + 1:000}";

    public void ReplaceRecord(LocatedTestCase found, string text)
    {
        var note = _texts[found.Path];
        var start = note.IndexOf(found.Record.Text, StringComparison.Ordinal);

        _texts[found.Path] = $"{note[..start]}{text}{note[(start + found.Record.Text.Length)..]}";
    }

    public string EolOf(string path) => TestCaseEdits.EolOf(_texts[path]);

    public IReadOnlyList<NoteWrite> Changes()
    {
        return _texts
            .Where(note => !notes.TryGetValue(note.Key, out var before) || before.TrimEnd() != note.Value.TrimEnd())
            .Select(note => new NoteWrite(note.Key, notes.GetValueOrDefault(note.Key), note.Value))
            .OrderBy(write => write.Path, StringComparer.Ordinal)
            .ToList();
    }
}
