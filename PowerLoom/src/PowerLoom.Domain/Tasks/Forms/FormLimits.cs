using System.Text.RegularExpressions;

namespace PowerLoom.Domain.Tasks.Forms;

// What an answer form may hold: small on purpose, so a form stays a quick decision and a note stays short.
public static partial class FormLimits
{
    public const int MaxFields = 20;
    public const int MaxLabel = 120;
    public const int MinOptions = 2;
    public const int MaxOptions = 20;
    public const int MaxButtons = 6;
    public const int MaxOption = 80;
    public const int MaxCommentChars = 4000;

    // Pasted query results and logs are text answers (a human task's steps), so a text answer may be long.
    public const int MaxTextChars = 50000;

    public static bool IsValidId(string id) => Id().IsMatch(id);

    [GeneratedRegex("^[A-Za-z][A-Za-z0-9_-]{0,39}$")]
    private static partial Regex Id();
}
