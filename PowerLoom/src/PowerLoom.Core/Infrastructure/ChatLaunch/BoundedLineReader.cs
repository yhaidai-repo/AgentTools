using System.Buffers;
using System.Text;

namespace PowerLoom.Infrastructure.ChatLaunch;

// StreamReader.ReadLineAsync has no length bound. This stops before an unexpectedly large line is allocated.
public sealed class BoundedLineReader(TextReader reader, int lengthLimit) : IDisposable
{
    private const int BufferSize = 8 * 1024;

    private readonly char[] _buffer = ArrayPool<char>.Shared.Rent(BufferSize);
    private int _position;
    private int _length;

    public async Task<string?> ReadLineAsync(CancellationToken cancellation)
    {
        var line = new StringBuilder();

        while (line.Length <= lengthLimit && await FillAsync(cancellation))
        {
            var pending = _buffer.AsSpan(_position, _length - _position);
            var newline = pending.IndexOf('\n');

            if (newline < 0)
            {
                line.Append(pending);
                _position = _length;

                continue;
            }

            line.Append(pending[..newline]);
            _position += newline + 1;

            return line.Length <= lengthLimit ? line.ToString() : null;
        }

        return line.Length is > 0 && line.Length <= lengthLimit ? line.ToString() : null;
    }

    public void Dispose() => ArrayPool<char>.Shared.Return(_buffer);

    private async Task<bool> FillAsync(CancellationToken cancellation)
    {
        if (_position < _length)
            return true;

        _position = 0;
        _length = await reader.ReadAsync(_buffer.AsMemory(0, BufferSize), cancellation);

        return _length > 0;
    }
}
