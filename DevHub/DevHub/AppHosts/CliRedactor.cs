using System.Text.RegularExpressions;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.AppHosts;

// The CLI prints the dashboard's login URL with its token. DevHub's output goes to agents, so the token is cut out of
// everything of the CLI's that is passed on.
public static partial class CliRedactor
{
    private const int TailLines = 20;

    public static string Clean(string text) => LoginToken().Replace(text, "${prefix}<hidden>");

    public static string[] Tail(CliResult result) =>
        $"{result.Output}\n{result.Errors}"
            .Split('\n')
            .Select(line => line.TrimEnd('\r'))
            .Where(line => line.Length > 0)
            .TakeLast(TailLines)
            .Select(Clean)
            .ToArray();

    [GeneratedRegex("""(?<prefix>[?&]t=)[^\s"'&<>]+""", RegexOptions.IgnoreCase)]
    private static partial Regex LoginToken();
}
