using PowerLoom.Features.Cleanup.Models;

namespace PowerLoom.Features.Cleanup;

// The storage a cleanup store takes for a vault: everything in it, not only what is past its buffer.
public interface IStorageArea
{
    string Store { get; }

    Task<AreaSize> MeasureAsync(string vault, CancellationToken cancellation);
}
