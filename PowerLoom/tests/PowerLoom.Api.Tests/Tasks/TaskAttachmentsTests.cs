using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Pbis.Attachments.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Tasks;

// Files on a task (user decision 2026-11-06): a task still to do takes them, kept on the task alone when no PBI is behind
// it; a closed task and an unknown one are refused, and so is an upload without files.
[Collection(PowerLoomCollection.Name)]
public sealed class TaskAttachmentsTests(PowerLoomHost host)
{
    [Fact]
    public async Task A_task_without_a_pbi_keeps_its_files_and_a_closed_one_is_refused()
    {
        await SeedAsync();

        var stored = await UploadAsync("GT-FILES-1", "notes.txt");
        var blocked = await UploadAsync("GT-FILES-3", "later.md");
        var closed = await PostAsync("GT-FILES-2", "late.txt");
        var unknown = await PostAsync("GT-FILES-404", "lost.txt");
        var empty = await PostEmptyAsync("GT-FILES-1");
        var rows = await LoadAsync();

        Assert.Single(stored!.Refs);
        Assert.Single(blocked!.Refs);
        Assert.Equal((HttpStatusCode.Conflict, HttpStatusCode.NotFound, HttpStatusCode.BadRequest), (closed, unknown, empty));
        Assert.Equal([("GT-FILES-1", null, "notes.txt", "hello"), ("GT-FILES-3", null, "later.md", "hello")], rows.Select(row => (row.ItemId, row.PbiId, row.FileName, row.Text)).ToList());
    }

    private async Task<StoredAttachments?> UploadAsync(string id, string fileName)
    {
        using var client = host.Host.Server.CreateClient();
        using var response = await client.PostAsync($"/api/tasks/{id}/attachments", Files(fileName));

        response.EnsureSuccessStatusCode();

        return await response.Content.ReadFromJsonAsync<StoredAttachments>();
    }

    private async Task<HttpStatusCode> PostAsync(string id, string fileName)
    {
        using var client = host.Host.Server.CreateClient();
        using var response = await client.PostAsync($"/api/tasks/{id}/attachments", Files(fileName));

        return response.StatusCode;
    }

    private async Task<HttpStatusCode> PostEmptyAsync(string id)
    {
        using var client = host.Host.Server.CreateClient();
        using var content = new MultipartFormDataContent { { new StringContent("nothing"), "note" } };
        using var response = await client.PostAsync($"/api/tasks/{id}/attachments", content);

        return response.StatusCode;
    }

    private static MultipartFormDataContent Files(string fileName) => new() { { new ByteArrayContent("hello"u8.ToArray()), "files", fileName } };

    private async Task<List<Attachment>> LoadAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return await db.Attachments.AsNoTracking().Where(row => row.ItemId != null && row.ItemId.StartsWith("GT-FILES-")).OrderBy(row => row.Id).ToListAsync();
    }

    private async Task SeedAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(AgentTask("GT-FILES-1", ItemStatus.Open));
        db.LocalItems.Add(AgentTask("GT-FILES-2", ItemStatus.Done));
        db.LocalItems.Add(AgentTask("GT-FILES-3", ItemStatus.Blocked));
        await db.SaveChangesAsync();
    }

    private static LocalItem AgentTask(string id, ItemStatus status) => new() { Id = id, Kind = ItemKinds.Research, Vault = PowerLoomHost.Vault, Title = id, Body = "Read the files", Status = status, Assignee = "agent:*", HeldBy = "[]" };
}
