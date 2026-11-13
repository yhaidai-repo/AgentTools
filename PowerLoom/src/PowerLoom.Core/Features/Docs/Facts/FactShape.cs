namespace PowerLoom.Features.Docs.Facts;

// What a fact's claim, its place and its period must look like, for a proposal and for a fact a chat adds directly. A register
// record is a heading and its lines: a line break or a heading line would start a record of its own.
public static class FactShape
{
    public const int ClaimMax = 300;
    public const int CheckedInMax = 300;

    public static string? ProblemOf(string? claim, string? checkedIn, int? recheckDays)
    {
        if (string.IsNullOrWhiteSpace(claim) || !IsOneLine(claim, ClaimMax))
            return $"claim is one short line (at most {ClaimMax} characters) that is no heading.";

        if (checkedIn is not null && !IsOneLine(checkedIn, CheckedInMax))
            return $"checkedIn is one line (at most {CheckedInMax} characters): a file, a symbol or a note.";

        return FactPeriod.ProblemOf(recheckDays);
    }

    private static bool IsOneLine(string text, int max) => text.Length <= max && text.IndexOfAny(['\r', '\n']) < 0 && !text.TrimStart().StartsWith('#');
}
