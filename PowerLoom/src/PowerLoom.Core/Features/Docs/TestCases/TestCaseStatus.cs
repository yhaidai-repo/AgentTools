namespace PowerLoom.Features.Docs.TestCases;

// A case's status: Draft (planned, never run in an approved run), Active, or Retired (`[RESOLVED]` in its heading reads as retired too).
public static class TestCaseStatus
{
    public const string Draft = "Draft";
    public const string Active = "Active";
    public const string Retired = "Retired";
}
