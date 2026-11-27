namespace DevHub.AppHost.Values;

// "@values:<name>" reads a named value of the run's environment, "@values:<environment>:<name>" of another one.
internal readonly record struct ValuesReference(string? Environment, string Name)
{
    private const string Prefix = "@values:";
    private const char Separator = ':';

    public static bool IsReference(string raw) => raw.StartsWith(Prefix, StringComparison.Ordinal);

    public static ValuesReference Parse(string raw)
    {
        var text = raw[Prefix.Length..];
        var separator = text.IndexOf(Separator);

        return separator < 0
            ? new ValuesReference(null, text)
            : new ValuesReference(text[..separator], text[(separator + 1)..]);
    }

    public static string Of(string name, string? environment = null) =>
        environment is null ? $"{Prefix}{name}" : $"{Prefix}{environment}{Separator}{name}";
}
