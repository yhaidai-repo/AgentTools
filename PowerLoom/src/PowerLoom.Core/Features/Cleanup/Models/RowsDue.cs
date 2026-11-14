namespace PowerLoom.Features.Cleanup.Models;

// What a cleaner's measuring query counts: the rows past the buffer and their size.
public sealed record RowsDue(int Rows, long Bytes);
