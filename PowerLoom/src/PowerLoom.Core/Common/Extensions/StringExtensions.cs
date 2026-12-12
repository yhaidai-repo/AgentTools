namespace PowerLoom.Common.Extensions;

public static class StringExtensions
{
    public static string FirstLine(this string text) => text.ReplaceLineEndings("\n").Split('\n')[0];
}
