using System.Text.Json;

namespace DevHub.AppHost.Values;

// values.<environment>.json files in a folder kept outside every repo. A file may name another one it extends;
// its own values win.
internal sealed class ValuesFiles(string folder)
{
    private const string ExtendsKey = "$extends";
    private const int MaxExtendsDepth = 5;

    public string Folder => folder;

    public IReadOnlyDictionary<string, string> Read(string environment)
    {
        var merged = new Dictionary<string, string>();

        foreach (var file in Chain(environment).Reverse())
        {
            foreach (var (name, value) in file.Where(entry => entry.Key != ExtendsKey))
            {
                merged[name] = value;
            }
        }

        return merged;
    }

    private IEnumerable<Dictionary<string, string>> Chain(string environment)
    {
        var next = (string?)environment;
        var depth = 0;

        while (next is not null)
        {
            if (++depth > MaxExtendsDepth)
            {
                throw new InvalidOperationException($"Values '{environment}' extends more than {MaxExtendsDepth} levels deep.");
            }

            var file = ReadFile(next);

            yield return file;

            next = file.GetValueOrDefault(ExtendsKey);
        }
    }

    private Dictionary<string, string> ReadFile(string environment)
    {
        var path = Path.Combine(folder, $"values.{environment}.json");

        if (!File.Exists(path))
        {
            throw new FileNotFoundException($"Values file '{path}' not found.", path);
        }

        return JsonSerializer.Deserialize<Dictionary<string, string>>(File.ReadAllText(path)) ?? [];
    }
}
