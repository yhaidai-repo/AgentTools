namespace PowerLoom.Features.Cleanup.Models;

// How much one storage area holds; `Note` says why it couldn't be measured, wholly (Bytes is 0) or in part.
public sealed record AreaSize(long Bytes, string? Note = null)
{
    public static AreaSize Unknown(string note) => new(0, note);
}
