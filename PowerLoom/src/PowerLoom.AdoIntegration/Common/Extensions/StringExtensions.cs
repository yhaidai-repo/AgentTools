namespace PowerLoom.AdoIntegration.Common.Extensions;

public static class StringExtensions
{
    // A number too long for a work item id is none.
    public static int? ToWorkItemId(this string digits) => int.TryParse(digits, out var id) ? id : null;
}
