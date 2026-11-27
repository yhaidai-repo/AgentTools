using System.Collections.Concurrent;

namespace DevHub.AppHost.Hooks;

// Lets a hook that names "oncePerRepo" run once per key while resources of one repo start together: the first caller
// runs it, the others wait for that run and share its result. A run that failed is forgotten, so the next start retries.
internal sealed class HookGate
{
    private readonly ConcurrentDictionary<string, Lazy<Task>> runs = [];

    public async Task RunOnceAsync(string key, Func<Task> run)
    {
        var shared = runs.GetOrAdd(key, _ => new Lazy<Task>(run));

        try
        {
            await shared.Value;
        }
        catch
        {
            runs.TryRemove(KeyValuePair.Create(key, shared));

            throw;
        }
    }
}
