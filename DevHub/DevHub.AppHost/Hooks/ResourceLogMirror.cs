using System.Text;

namespace DevHub.AppHost.Hooks;

// Copies the console lines of a resource into a file for as long as it lives: an after-start hook is a separate process,
// and the file is how it reads what the resource printed (DEVHUB_RESOURCE_LOG).
internal sealed class ResourceLogMirror : IAsyncDisposable
{
    private readonly CancellationTokenSource stop = new();
    private readonly Task copying;

    private ResourceLogMirror(IAsyncEnumerable<IReadOnlyList<LogLine>> lines, string path)
    {
        copying = CopyAsync(lines, path, stop.Token);
    }

    public static ResourceLogMirror Start(IAsyncEnumerable<IReadOnlyList<LogLine>> lines, string path) => new(lines, path);

    // Where DevHub keeps the files of the stack (LOCAL_STACK_DIR); without it the stack folder next to the values.
    public static string PathOf(string resource, string valuesDirectory)
    {
        var stackFolder = System.Environment.GetEnvironmentVariable("LOCAL_STACK_DIR") is { Length: > 0 } folder ? folder : Path.Combine(valuesDirectory, "stack");

        return Path.Combine(stackFolder, $"console-{resource}.log");
    }

    public async ValueTask DisposeAsync()
    {
        await stop.CancelAsync();
        await copying;
        stop.Dispose();
    }

    private static async Task CopyAsync(IAsyncEnumerable<IReadOnlyList<LogLine>> lines, string path, CancellationToken cancellationToken)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);

        await using var file = new FileStream(path, FileMode.Create, FileAccess.Write, FileShare.ReadWrite);
        await using var writer = new StreamWriter(file, new UTF8Encoding(false)) { AutoFlush = true };

        try
        {
            await foreach (var batch in lines.WithCancellation(cancellationToken))
            {
                await WriteAsync(writer, batch);
            }
        }
        catch (OperationCanceledException)
        {
        }
    }

    private static async Task WriteAsync(StreamWriter writer, IReadOnlyList<LogLine> batch)
    {
        foreach (var line in batch)
        {
            await writer.WriteLineAsync(line.Content);
        }
    }
}
