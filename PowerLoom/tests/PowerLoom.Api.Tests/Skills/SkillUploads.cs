using System.IO.Compression;
using System.Text;

namespace PowerLoom.Api.Tests.Skills;

// Uploads as the Skills tab posts them (each file's name is its path inside the upload) and the .zips they may carry.
internal static class SkillUploads
{
    // The Unix mode of a symbolic link, in the high half of a zip entry's external attributes.
    private const int SymlinkAttributes = unchecked((int)0xA1FF0000);

    public static Task<HttpResponseMessage> PostAsync(PowerLoomHost host, bool replace, params (string Path, string Content)[] files)
    {
        return PostBytesAsync(host, replace, files.Select(file => (file.Path, Encoding.UTF8.GetBytes(file.Content))).ToArray());
    }

    public static async Task<HttpResponseMessage> PostBytesAsync(PowerLoomHost host, bool replace, params (string Path, byte[] Bytes)[] files)
    {
        using var client = host.Host.Server.CreateClient();
        using var content = new MultipartFormDataContent();

        foreach (var (path, bytes) in files)
            content.Add(new ByteArrayContent(bytes), "files", path);

        if (replace)
            content.Add(new StringContent("true"), "replace");

        return await client.PostAsync("/api/skills/upload", content);
    }

    public static byte[] Zip(params (string Path, string Content)[] entries)
    {
        return Build(archive =>
        {
            foreach (var (path, content) in entries)
                Add(archive.CreateEntry(path), content);
        });
    }

    public static byte[] ZipWithLink(string skillPath, string skillContent, string linkPath, string linkTarget)
    {
        return Build(archive =>
        {
            Add(archive.CreateEntry(skillPath), skillContent);

            var link = archive.CreateEntry(linkPath);

            link.ExternalAttributes = SymlinkAttributes;
            Add(link, linkTarget);
        });
    }

    private static byte[] Build(Action<ZipArchive> fill)
    {
        using var stream = new MemoryStream();

        using (var archive = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
        {
            fill(archive);
        }

        return stream.ToArray();
    }

    private static void Add(ZipArchiveEntry entry, string content)
    {
        using var writer = new StreamWriter(entry.Open());

        writer.Write(content);
    }
}
