using DevSecrets.DevHub.Secrets;

namespace DevSecrets.DevHub.Stacks;

// Service logs can print what they were configured with: the values of DevHub's redaction list are cut out of the lines
// DevHub puts into a stack's output.
public sealed class LogRedactor(DevSecretValues secrets)
{
    private const string Hidden = "<secret>";

    public IEnumerable<string> Clean(IEnumerable<string> lines)
    {
        // The longest first: a value that holds a shorter one is replaced whole.
        var values = secrets.RedactionValues().OrderByDescending(value => value.Length).ToArray();

        return lines.Select(line => values.Aggregate(line, (text, value) => text.Replace(value, Hidden, StringComparison.Ordinal))).ToList();
    }
}
