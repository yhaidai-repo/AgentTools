using DevHub.AppHost.Models;

namespace DevHub.AppHost.Hosting;

// Some resources only work when an environment variable has a given value. A variable set with setx is missing in
// shells opened before it, so the user's own setting counts too. The resource gets the expected value either way; the
// check itself is a step of StartPlan.
internal static class RequiredEnvironment
{
    public static void WithRequiredEnvironment<T>(this IResourceBuilder<T> resource, ResourceContext context)
        where T : IResource, IResourceWithEnvironment
    {
        foreach (var (variable, expected) in context.Resource.RequiresEnv)
        {
            resource.WithEnvironment(variable, expected);
        }
    }

    public static void Assert(string resource, IReadOnlyDictionary<string, string> required)
    {
        var wrong = required.Where(entry => !Holds(entry.Key, entry.Value)).Select(entry => $"{entry.Key} must be '{entry.Value}' (setx {entry.Key} {entry.Value})");

        if (wrong.Any())
        {
            throw new InvalidOperationException($"{resource}: environment variable {string.Join("; ", wrong)}");
        }
    }

    private static bool Holds(string variable, string expected)
    {
        var value = Environment.GetEnvironmentVariable(variable) ?? Environment.GetEnvironmentVariable(variable, EnvironmentVariableTarget.User);

        return value == expected;
    }
}
