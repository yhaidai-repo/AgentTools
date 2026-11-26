using System.Text;

namespace DevSecrets.DevHub.AppHosts;

// Collects a process's output line by line, so what arrived is available while the pipe is still open.
internal sealed class OutputCollector
{
    private readonly Lock _gate = new();
    private readonly StringBuilder _text = new();

    public OutputCollector(StreamReader reader)
    {
        Completion = CollectAsync(reader);
    }

    public Task Completion { get; }

    public string Text
    {
        get
        {
            lock (_gate)
            {
                return _text.ToString();
            }
        }
    }

    private async Task CollectAsync(StreamReader reader)
    {
        try
        {
            while (await reader.ReadLineAsync() is { } line)
                Append(line);
        }
        catch (Exception e) when (e is IOException or ObjectDisposedException)
        {
            // The call ended while a detached child still held the pipe: what was collected is the answer.
        }
    }

    private void Append(string line)
    {
        lock (_gate)
        {
            _text.Append(line).Append('\n');
        }
    }
}
