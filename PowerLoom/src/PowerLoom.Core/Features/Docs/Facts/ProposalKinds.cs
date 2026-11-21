namespace PowerLoom.Features.Docs.Facts;

// The register a proposed claim can be added to, and what each one is called on the question's buttons and in the capture module.
// A proposal without a kind (every one made before kinds existed) is a fact.
public static class ProposalKinds
{
    public const string Fact = "fact";
    public const string KnownIssue = "known-issue";
    public const string OpenQuestion = "open-question";

    public static readonly string[] All = [Fact, KnownIssue, OpenQuestion];

    public static string Normalized(string? kind) => string.IsNullOrWhiteSpace(kind) ? Fact : kind;

    public static string? ProblemOf(string? kind) =>
        All.Contains(Normalized(kind)) ? null : $"kind is {Fact}, {KnownIssue} or {OpenQuestion}: the register the claim is proposed for.";

    public static string ButtonOf(string kind) => kind switch
    {
        KnownIssue => "Add as known issue",
        OpenQuestion => "Add as open question",
        _ => "Add as fact",
    };

    public static string? KindOfButton(string? button) => All.FirstOrDefault(kind => ButtonOf(kind) == button);

    public static string CaptureKindOf(string kind) => kind switch
    {
        KnownIssue => "issues",
        OpenQuestion => "questions",
        _ => "facts",
    };

    public static string RegisterSuffixOf(string kind) => kind switch
    {
        KnownIssue => "known-issues",
        OpenQuestion => "open-questions",
        _ => "facts",
    };

    public static string RegisterPathOf(string project, string kind) => $"{project}/{project}-{RegisterSuffixOf(kind)}.md";

    public static string TitleLabelOf(string kind) => kind switch
    {
        KnownIssue => "Known issue",
        OpenQuestion => "Open question",
        _ => "Fact",
    };
}
