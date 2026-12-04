using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace PowerLoom.Features.Docs.TestCases;

// The version of a case a run read: the first 12 hex characters of the sha256 of its record without the `Last result` line and the identity
// marker (both machine-owned, so a new result is no change), with LF line endings and trimmed. A text change from a run that carries another
// version than the record's now is refused: a person changed the case since.
public static partial class TestCaseVersion
{
    private const int Length = 12;

    public static string Of(string recordText)
    {
        var lines = recordText.Replace("\r\n", "\n").Split('\n').Where(line => !MachineLine().IsMatch(line));
        var canonical = string.Join("\n", lines).Trim();

        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(canonical)))[..Length];
    }

    [GeneratedRegex(@"^(- Last result:.*|<!-- powerloom-case:[0-9a-f]{12} -->\s*)$")]
    private static partial Regex MachineLine();
}
