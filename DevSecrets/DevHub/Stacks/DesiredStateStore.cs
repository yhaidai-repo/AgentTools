using System.Text.Json;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Stacks;

// The project's DesiredStack in its stack folder: it survives a restarted AppHost and a restarted DevHub.
public sealed class DesiredStateStore(string stackDir)
{
    public const string FileName = "devhub-desired.json";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    private readonly Lock _gate = new();

    private string FilePath => Path.Combine(stackDir, FileName);

    // None when there is no file, and when it is damaged (Read says so).
    public DesiredStack? Load() => Read().Value;

    public HubResult<DesiredStack?> Read()
    {
        lock (_gate)
        {
            if (!File.Exists(FilePath))
                return HubResult<DesiredStack?>.Ok(null);

            return Parse(File.ReadAllText(FilePath));
        }
    }

    // Written aside and moved into place: a write cut short leaves the file as it was.
    public void Save(DesiredStack desired)
    {
        lock (_gate)
        {
            var written = $"{FilePath}.tmp";

            Directory.CreateDirectory(stackDir);
            File.WriteAllText(written, JsonSerializer.Serialize(desired, Json));
            File.Move(written, FilePath, overwrite: true);
        }
    }

    public void Delete()
    {
        lock (_gate)
        {
            if (File.Exists(FilePath))
                File.Delete(FilePath);
        }
    }

    private HubResult<DesiredStack?> Parse(string text)
    {
        try
        {
            var desired = JsonSerializer.Deserialize<DesiredStack>(text, Json);

            return desired is null ? Damaged() : HubResult<DesiredStack?>.Ok(desired);
        }
        catch (JsonException)
        {
            return Damaged();
        }
    }

    private HubResult<DesiredStack?> Damaged() =>
        HubResult<DesiredStack?>.From(HubResult.Failed($"The stack's state file {FilePath} is damaged: stop the stack (DELETE /stack) to remove it."));
}
