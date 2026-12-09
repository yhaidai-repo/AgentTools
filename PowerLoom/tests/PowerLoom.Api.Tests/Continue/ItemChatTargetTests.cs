using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Continue.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Continue;

[Collection(PowerLoomCollection.Name)]
public sealed class ItemChatTargetTests(PowerLoomHost host)
{
    private const string ObjectEvidenceData = """{"type":"question","project":"shop","default":["7 days"],"options":["7 days","30 days"],"evidence":[{"source":"agent","ref":"RT-39657-005","note":"the refinement"},"RUN-812"]}""";

    [Fact]
    public async Task A_question_whose_evidence_is_objects_opens_its_chat()
    {
        await StoreItemAsync("Q-38736-902", ObjectEvidenceData);

        var link = await host.Host.PostJson(new OpenChatRequest(ChatKind.Item, "Q-38736-902"), "/api/chats").Receive<ChatLink>();

        Assert.StartsWith("claude://code/new?", link!.Url);
    }

    [Fact]
    public async Task A_finding_with_object_evidence_opens_its_chat_with_the_project_registers()
    {
        await StoreItemAsync("F-902", ObjectEvidenceData, kind: ItemKinds.Finding);

        var link = await host.Host.PostJson(new OpenChatRequest(ChatKind.Item, "F-902"), "/api/chats").Receive<ChatLink>();

        Assert.StartsWith("claude://code/new?", link!.Url);
    }

    private async Task StoreItemAsync(string id, string data, string kind = ItemKinds.Question)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = id, Kind = kind, Vault = PowerLoomHost.Vault, Title = "Which way?", Status = ItemStatus.Open, Assignee = "human", HeldBy = "[]", Data = data });

        await db.SaveChangesAsync();
    }
}
