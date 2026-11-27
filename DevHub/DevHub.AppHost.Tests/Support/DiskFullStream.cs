namespace DevHub.AppHost.Tests.Support;

// A request body whose read fails the way a full disk or a dropped connection does.
internal sealed class DiskFullStream : MemoryStream
{
    public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default) =>
        throw new IOException("There is not enough space on the disk.");
}
