using PowerLoom.Features.Docs.TestCases.Models;
using System.Globalization;
using System.Text.RegularExpressions;

namespace PowerLoom.Features.Docs.TestCases;

// What a request to change a repo's test cases must satisfy; each check answers the problem to report, or null.
public static partial class TestCaseChecks
{
    public const int MaxCases = 50;

    private const int TitleMax = 200;
    private const int FieldMax = 2_000;
    private const int StepsMax = 30;
    private const int BuildMax = 200;
    private const int BugMax = 100;
    private const int FeatureNotesMax = 5;
    private const int NotePathMax = 300;

    private static readonly string[] Origins = ["agent", "hand", "ado"];
    private static readonly string[] Verdicts = ["pass", "fail", "blocked", "not_run"];

    public static string? SaveProblem(string? repo, int cases, int results)
    {
        if (RepoProblem(repo) is { } repoProblem)
        {
            return repoProblem;
        }

        if (cases + results == 0)
        {
            return "send cases or results.";
        }

        return cases > MaxCases || results > MaxCases ? $"send at most {MaxCases} cases and {MaxCases} results." : null;
    }

    // The repo's name goes into a new note's folder, so it is a plain name.
    public static string? RepoProblem(string? repo)
    {
        if (string.IsNullOrWhiteSpace(repo))
        {
            return "name the repo of the test cases.";
        }

        return RepoName().IsMatch(repo) ? null : "a repo name is letters, digits, spaces and . _ - only.";
    }

    public static string? AddOriginProblem(string? origin)
    {
        return origin is null or "hand" or "agent" ? null : "origin is hand or agent.";
    }

    public static string? DraftProblem(TestCaseDraftRequest draft)
    {
        if (!string.IsNullOrWhiteSpace(draft.Id) && IdProblem(draft.Id) is { } idProblem)
        {
            return idProblem;
        }

        if (FeatureProblem(draft.Feature) is { } featureProblem)
        {
            return featureProblem;
        }

        if (!Origins.Contains(draft.Origin))
        {
            return "a case's origin is agent, hand or ado.";
        }

        if (draft.Identity is not null && !Identity().IsMatch(draft.Identity))
        {
            return "a case's identity is 12 lowercase hex characters.";
        }

        return FeatureNotesProblem(draft.FeatureNotes) ?? ContentProblem(TestCaseRender.TextOf(draft));
    }

    public static string? FeatureProblem(string? feature)
    {
        return feature is not null && Feature().IsMatch(feature) ? null : "a feature is a slug: lowercase letters, digits and -, at most 60, starting with a letter or digit.";
    }

    // The same slug as a feature, in either case, so a key may keep a repo's own capitals (AgentTools).
    public static string? FolderKeyProblem(string key)
    {
        return FolderKey().IsMatch(key) ? null : "a test-case folder is letters, digits and -, at most 60, starting with a letter or digit.";
    }

    public static string? IdProblem(string? id) => id is not null && CaseId().IsMatch(id) ? null : $"{id} isn't a case id (CASE-nnn).";

    public static bool IsNotePath(string path) => path.Length <= NotePathMax && NotePath().IsMatch(path) && !path.Contains("..", StringComparison.Ordinal);

    public static string? ContentProblem(TestCaseText content)
    {
        if (new[] { content.Title, content.Criterion, content.Source, content.Expected }.Any(string.IsNullOrWhiteSpace))
        {
            return "a case needs its title, criterion, source and expected result.";
        }

        if (content.Title.Length > TitleMax)
        {
            return $"a case's title is at most {TitleMax} characters.";
        }

        if (content.Steps.Count is 0 or > StepsMax || content.Steps.Any(string.IsNullOrWhiteSpace))
        {
            return $"a case has 1 to {StepsMax} steps, none blank.";
        }

        var fields = new[] { content.Criterion, content.Source, content.Data, content.Expected }.Concat(content.Steps);

        return fields.Any(field => field.Length > FieldMax) ? $"each field and step of a case is at most {FieldMax:N0} characters." : null;
    }

    public static string? ResultProblem(TestCaseResultRequest result)
    {
        if (string.IsNullOrWhiteSpace(result.Id) && string.IsNullOrWhiteSpace(result.Identity))
        {
            return "a result names its case (id, or identity for a case the same save adds).";
        }

        if (!string.IsNullOrWhiteSpace(result.Id) && IdProblem(result.Id) is { } idProblem)
        {
            return idProblem;
        }

        if (!Verdicts.Contains(result.Verdict))
        {
            return "a result's verdict is pass, fail, blocked or not_run.";
        }

        return ResultDetailsProblem(result);
    }

    private static string? ResultDetailsProblem(TestCaseResultRequest result)
    {
        if (!DateOnly.TryParseExact(result.Date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
        {
            return "a result's date is yyyy-MM-dd.";
        }

        if (string.IsNullOrWhiteSpace(result.Build) || result.Build.Length > BuildMax)
        {
            return $"a result names its build or commit, at most {BuildMax} characters.";
        }

        if (result.RunId is null || !RunId().IsMatch(result.RunId))
        {
            return "a result's run is RUN-<n>.";
        }

        return result.Bug?.Length > BugMax ? $"a result's bug is at most {BugMax} characters." : null;
    }

    private static string? FeatureNotesProblem(IReadOnlyList<string>? notes)
    {
        if (notes is null)
        {
            return null;
        }

        if (notes.Count > FeatureNotesMax)
        {
            return $"a feature has at most {FeatureNotesMax} feature notes.";
        }

        return notes.All(IsNotePath) ? null : "a feature note is a vault path of a .md note (no .., no drive).";
    }

    [GeneratedRegex(@"^[A-Za-z0-9._ -]+\z")]
    private static partial Regex RepoName();

    [GeneratedRegex(@"^[a-z0-9][a-z0-9-]{0,59}\z")]
    private static partial Regex Feature();

    [GeneratedRegex(@"^[A-Za-z0-9][A-Za-z0-9-]{0,59}\z")]
    private static partial Regex FolderKey();

    [GeneratedRegex(@"^CASE-\d+\z")]
    private static partial Regex CaseId();

    [GeneratedRegex(@"^[0-9a-f]{12}\z")]
    private static partial Regex Identity();

    [GeneratedRegex(@"^(RUN-)?\d+\z")]
    private static partial Regex RunId();

    [GeneratedRegex(@"^[^/\\:*?""<>|\r\n][^\\:*?""<>|\r\n]*\.md\z")]
    private static partial Regex NotePath();
}
