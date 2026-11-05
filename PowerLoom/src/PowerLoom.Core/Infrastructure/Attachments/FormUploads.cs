using PowerLoom.Infrastructure.Attachments.Models;

namespace PowerLoom.Infrastructure.Attachments;

// The files of a multipart upload as PowerLoom stores them: the bare file name, its type and its bytes.
public static class FormUploads
{
    public static async Task<List<UploadedFile>> ReadAsync(IFormFileCollection files, CancellationToken cancellation)
    {
        var uploads = new List<UploadedFile>();

        foreach (var file in files)
            uploads.Add(await ReadAsync(file, cancellation));

        return uploads;
    }

    private static async Task<UploadedFile> ReadAsync(IFormFile file, CancellationToken cancellation)
    {
        using var stream = new MemoryStream();

        await file.CopyToAsync(stream, cancellation);

        return new UploadedFile(Path.GetFileName(file.FileName), file.ContentType, stream.ToArray());
    }
}
