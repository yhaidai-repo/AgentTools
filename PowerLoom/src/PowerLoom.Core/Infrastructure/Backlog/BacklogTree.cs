using System.Text;
using System.Text.RegularExpressions;
using PowerLoom.Contracts;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Infrastructure.Backlog;

// The one place that computes where a note or file lives in a vault's backlog (plan AB stage 2), relative to the vault's
// backlog folder and with forward slashes. Every writer, the ref resolver's file lookup and the startup move use these paths:
//
//   pbi/PBI-<id>-<slug>/PBI-<id>.md               a work item's note; a child nests the same way inside its parent's folder
//     attachments/ATT-<n>-<name>                  the work item's files
//     questions|research|items/<itemId>.md        the items that are not tasks
//     management/<taskId>.md                      a task outside a flow, with <taskId>/RUN-<n>/result.md and <taskId>/attachments/
//     flows/FL-<id>/FX-<n>/<taskId>.md            a task of a flow execution, shaped the same
//   tasks/<taskId>.md                             a task without a PBI, shaped the same
//
// A folder's slug is fixed when the folder is first made; callers pass the stored slug (SlugOf) so a rename moves nothing.
// A path built here is safe on Windows and Linux: segments use plain characters, never end in a dot or space, are no
// reserved device name, and the whole path stays short enough for Windows' 260 characters under the vault's own root.
public static partial class BacklogTree
{
    public const string PbiRoot = "pbi";
    public const string TaskRoot = "tasks";
    public const string ManagementFolder = "management";
    public const string FlowsFolder = "flows";
    public const string AttachmentsFolder = "attachments";
    public const string AssetsFolder = "assets";
    public const string ResultFileName = "result.md";

    public const int SlugMax = 40;

    // A work item's folder, and any path in the tree, stay under these so the files below them still fit Windows' limit.
    public const int FolderPathMax = 150;
    public const int PathMax = 210;
    public const int SegmentMax = 80;
    public const int SegmentLimit = 100;
    private const int MinimumName = 16;

    // A work item's slug is shorter the deeper it is nested (40, 24 and 12 characters, then none: the id alone), so a tree of
    // long titles still fits a path. A folder keeps the slug it was made with, whatever level it is on later.
    private static readonly int[] SlugCaps = [SlugMax, 24, 12];

    private static readonly string[] ReservedNames = ["con", "prn", "aux", "nul", "com1", "com2", "com3", "com4", "com5", "com6", "com7", "com8", "com9", "lpt1", "lpt2", "lpt3", "lpt4", "lpt5", "lpt6", "lpt7", "lpt8", "lpt9"];

    public static string PbiName(int adoId) => $"PBI-{adoId}";

    // The title in plain lower-case letters and digits (accents dropped: "Über" is "uber"); empty when it has none (another
    // script), and the folder is then named by the id alone.
    public static string Slug(string title)
    {
        var slug = Edges().Replace(NotAlphanumeric().Replace(WithoutAccents(title.ToLowerInvariant()), "-"), "");

        return slug[..Math.Min(slug.Length, SlugMax)].TrimEnd('-');
    }

    // The slug a folder was made with: `pbi/PBI-12-the-slug` → `the-slug`; null for a folder this class did not make.
    public static string? SlugOf(string pbiFolder)
    {
        var match = FolderName().Match(pbiFolder[(pbiFolder.LastIndexOf('/') + 1)..]);

        return match.Success && match.Groups[1].Length > 0 ? match.Groups[1].Value : null;
    }

    // A work item's folder; its slug is cut to its level's cap and to what the nesting leaves of FolderPathMax, and a folder that
    // does not fit even without it is refused (a tree deeper than a path can hold is a problem to show, not a path to guess).
    public static Outcome<string> PbiFolder(string? parentFolder, int adoId, string slug)
    {
        var parent = parentFolder is null ? PbiRoot : $"{parentFolder}/{PbiRoot}";
        var room = FolderPathMax - parent.Length - PbiName(adoId).Length - 2;

        if (room < -1)
            return Outcome<string>.Failure(Problem.Invalid($"PBI-{adoId} is nested too deep for a folder path (more than {FolderPathMax} characters)."));

        var allowed = Math.Min(CapAt(LevelUnder(parentFolder)), Math.Max(room, 0));
        var fitted = slug[..Math.Min(slug.Length, allowed)].TrimEnd('-');
        var name = fitted.Length == 0 ? PbiName(adoId) : $"{PbiName(adoId)}-{fitted}";

        return Outcome<string>.Success($"{parent}/{name}");
    }

    // The folder the work item already has when it is directly in its parent's and a valid path (whatever its slug is: a cap
    // that changed, or a title that was cut differently, moves nothing), else the folder PbiFolder makes.
    public static Outcome<string> PbiFolderFor(string? parentFolder, int adoId, string slug, string? existingFolder)
    {
        var isKept = existingFolder is not null && IsDirectlyIn(existingFolder, parentFolder, adoId) && Check(existingFolder).Ok;

        return isKept ? Outcome<string>.Success(existingFolder!) : PbiFolder(parentFolder, adoId, slug);
    }

    public static string PbiNote(string pbiFolder, int adoId) => $"{pbiFolder}/{PbiName(adoId)}.md";

    public static string RefinementNote(string pbiFolder, int adoId) => $"{pbiFolder}/{PbiName(adoId)}-refinement.md";

    public static string DesignNote(string pbiFolder, int adoId) => $"{pbiFolder}/{PbiName(adoId)}-design.md";

    public static string ImplementNote(string pbiFolder, int adoId) => $"{pbiFolder}/{PbiName(adoId)}-implement.md";

    // Questions and research results keep their folders; the other items that are not tasks (human tasks, findings, reports).
    public static string ItemNote(string pbiFolder, string itemId, string kind) => $"{pbiFolder}/{ItemFolder(kind)}/{itemId}.md";

    public static string ManagementContainer(string pbiFolder) => $"{pbiFolder}/{ManagementFolder}";

    public static string ExecutionContainer(string pbiFolder, string flowId, string executionId) => $"{pbiFolder}/{FlowsFolder}/{flowId}/{executionId}";

    public static string TaskNote(string container, string taskId) => $"{container}/{taskId}.md";

    // Everything a task owns but its note: its runs and its input files.
    public static string TaskFolder(string taskNote) => taskNote[..^".md".Length];

    // A run's result; one whose run was deleted is named by its row.
    public static string ResultNote(string taskFolder, long? runId, int resultId) => $"{ResultFolder(taskFolder, runId, resultId)}/{ResultFileName}";

    public static string ResultAssets(string taskFolder, long? runId, int resultId) => $"{ResultFolder(taskFolder, runId, resultId)}/{AssetsFolder}";

    // A result whose task is deleted stays with its work item.
    public static string OrphanResultNote(string pbiFolder, long? runId, int resultId) => ResultNote(ManagementContainer(pbiFolder), runId, resultId);

    public static string AttachmentRef(int attachmentId) => $"ATT-{attachmentId}";

    // Uploads keep their name, prefixed with the attachment ref so two files of the same name never clash.
    public static string AttachmentFileName(int attachmentId, string fileName) => $"{AttachmentRef(attachmentId)}-{SafeName(fileName)}";

    // The name is cut to what the path has room for, so a deep folder never refuses a file for its name alone.
    public static string AttachmentFile(string parentFolder, int attachmentId, string fileName)
    {
        var prefix = $"{parentFolder}/{AttachmentsFolder}/{AttachmentRef(attachmentId)}-";

        return prefix + SafeName(fileName, Math.Clamp(PathMax - prefix.Length, MinimumName, SegmentMax));
    }

    public static string FolderOf(string path) => path[..path.LastIndexOf('/')];

    // A file name made of plain characters; cut to SegmentMax without losing its extension.
    public static string SafeName(string fileName, int max = SegmentMax)
    {
        var plain = UnsafeName().Replace(fileName, "-").Trim('-', '.');
        var name = plain.Length == 0 ? "file" : plain;

        return name.Length <= max ? name : CutKeepingExtension(name, max);
    }

    // Whether a path built or stored in the tree is safe to create on Windows and Linux: relative, no `.` or `..`, plain
    // segments, no reserved device name, not too long. The problem names what is wrong.
    public static Outcome<string> Check(string path)
    {
        var segments = path.Split('/');
        var wrong = segments.Select(SegmentProblem).FirstOrDefault(problem => problem is not null);

        if (path.Length == 0 || path.StartsWith('/') || path.Contains('\\'))
            return Outcome<string>.Failure(Problem.Invalid($"'{path}' is not a relative path with forward slashes."));

        if (wrong is not null)
            return Outcome<string>.Failure(Problem.Invalid($"'{path}': {wrong}"));

        return path.Length > PathMax ? Outcome<string>.Failure(Problem.Invalid($"'{path}' is {path.Length} characters; the longest path is {PathMax}.")) : Outcome<string>.Success(path);
    }

    private static string ResultFolder(string taskFolder, long? runId, int resultId) => $"{taskFolder}/{(runId is null ? $"RESULT-{resultId}" : $"RUN-{runId}")}";

    private static string ItemFolder(string kind) => kind switch { ItemKinds.Question => "questions", ItemKinds.ResearchResult => "research", _ => "items" };

    private static string CutKeepingExtension(string name, int max)
    {
        var dot = name.LastIndexOf('.');
        var extension = dot > 0 && name.Length - dot <= 10 && name.Length - dot < max ? name[dot..] : "";

        return $"{name[..(max - extension.Length)].TrimEnd('-', '.')}{extension}";
    }

    private static int CapAt(int level) => level <= SlugCaps.Length ? SlugCaps[level - 1] : 0;

    // The level a work item has under this parent folder: 1 at the top, one more for each work item folder above it.
    private static int LevelUnder(string? parentFolder) => parentFolder is null ? 1 : parentFolder.Split('/').Count(segment => segment.StartsWith("PBI-", StringComparison.Ordinal)) + 1;

    private static bool IsDirectlyIn(string folder, string? parentFolder, int adoId)
    {
        var parent = parentFolder is null ? PbiRoot : $"{parentFolder}/{PbiRoot}";
        var name = folder[(folder.LastIndexOf('/') + 1)..];

        return folder.Contains('/') && FolderOf(folder) == parent && (name == PbiName(adoId) || name.StartsWith($"{PbiName(adoId)}-", StringComparison.Ordinal));
    }

    // The Latin letters with accents, by their plain form. A table, not Unicode normalization: the app runs with invariant
    // globalization, where normalization leaves an accented letter as it is.
    private static string WithoutAccents(string lowerCaseText)
    {
        var plain = new StringBuilder(lowerCaseText.Length);

        foreach (var letter in lowerCaseText)
            plain.Append(PlainLetters.TryGetValue(letter, out var replacement) ? replacement : letter.ToString());

        return plain.ToString();
    }

    private static readonly Dictionary<char, string> PlainLetters = new[]
    {
        ("àáâãäåāăą", "a"), ("çćč", "c"), ("ďđ", "d"), ("èéêëēėęě", "e"), ("ğ", "g"), ("ìíîïīįı", "i"), ("ł", "l"), ("ñńň", "n"),
        ("òóôõöøōő", "o"), ("ŕř", "r"), ("śšş", "s"), ("ť", "t"), ("ùúûüūůűų", "u"), ("ýÿ", "y"), ("źżž", "z"), ("ß", "ss"), ("æ", "ae"), ("œ", "oe"), ("þ", "th"),
    }.SelectMany(group => group.Item1.Select(letter => (letter, group.Item2))).ToDictionary(pair => pair.letter, pair => pair.Item2);

    private static string? SegmentProblem(string segment)
    {
        if (segment is "" or "." or "..")
            return $"'{segment}' is not a folder or file name.";

        if (segment.Length > SegmentLimit)
            return $"'{segment}' is longer than a name can be.";

        if (InvalidCharacters().IsMatch(segment) || segment.EndsWith('.') || segment.EndsWith(' '))
            return $"'{segment}' has a character Windows does not allow in a name.";

        return ReservedNames.Contains(segment.Split('.')[0].ToLowerInvariant()) ? $"'{segment}' is a reserved device name on Windows." : null;
    }

    [GeneratedRegex("[^a-z0-9]+")]
    private static partial Regex NotAlphanumeric();

    [GeneratedRegex("^-+|-+$")]
    private static partial Regex Edges();

    [GeneratedRegex("[^A-Za-z0-9._-]+")]
    private static partial Regex UnsafeName();

    [GeneratedRegex(@"[<>:""|?*\\\u0000-\u001f]")]
    private static partial Regex InvalidCharacters();

    [GeneratedRegex(@"^PBI-\d+(?:-(.*))?$")]
    private static partial Regex FolderName();
}
