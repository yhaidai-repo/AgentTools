namespace PowerLoom.Common.Extensions;

public static class StringExtensions
{
    public static string FirstLine(this string text) => text.ReplaceLineEndings("\n").Split('\n')[0];

    public static bool IsSameUrlAs(this string url, string other) => string.Equals(WithoutTrailingSlash(url), WithoutTrailingSlash(other), StringComparison.OrdinalIgnoreCase);

    private static string WithoutTrailingSlash(string url) => url.Trim().TrimEnd('/');
}
