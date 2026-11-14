using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;

namespace PowerLoom.Api.Tests.Tasks;

// The check before files are sent with a new task: the store's own verdict, and nothing stored either way.
[Collection(PowerLoomCollection.Name)]
public sealed class CheckAttachmentsTests(PowerLoomHost host)
{
    private const string Taken = "check-attachments-notes.md";
    private const string Refused = "check-attachments-bundle.zip";

    private static readonly byte[] ZipBytes = [0x50, 0x4B, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x08, 0x00, 0xFF, 0xFE];

    [Fact]
    public async Task A_binary_file_is_refused_with_the_stores_reason_a_markdown_one_is_taken_and_nothing_is_stored()
    {
        using var client = host.Host.Server.CreateClient();
        using var markdown = Files((Taken, "# Notes"u8.ToArray()));
        using var withZip = Files((Taken, "# Notes"u8.ToArray()), (Refused, ZipBytes));
        using var taken = await client.PostAsync("/api/attachments/check", markdown);
        using var refused = await client.PostAsync("/api/attachments/check", withZip);
        var problem = await refused.Content.ReadFromJsonAsync<ProblemDetails>();

        Assert.Equal((HttpStatusCode.NoContent, HttpStatusCode.BadRequest), (taken.StatusCode, refused.StatusCode));
        Assert.StartsWith($"{Refused}: unsupported file type. Use .pdf", problem!.Detail);
        Assert.Equal(0, await StoredCountAsync());
    }

    private static MultipartFormDataContent Files(params (string Name, byte[] Bytes)[] files)
    {
        var content = new MultipartFormDataContent();

        foreach (var file in files)
            content.Add(new ByteArrayContent(file.Bytes), "files", file.Name);

        return content;
    }

    private async Task<int> StoredCountAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return await db.Attachments.CountAsync(row => row.FileName == Taken || row.FileName == Refused);
    }
}
