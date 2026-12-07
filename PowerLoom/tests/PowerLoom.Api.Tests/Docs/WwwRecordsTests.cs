using System.Net;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Docs.Records;
using PowerLoom.Features.Docs.Records.Models;
using PowerLoom.Persistence;
using Wolverine;
using Wolverine.Tracking;
using PowerLoom.Infrastructure.VaultScan.Models;

namespace PowerLoom.Api.Tests.Docs;

// www_create through PowerLoom's API (user decision 2026-10-26: its own tables are written there only): the record is
// stored and appended to the vault's www-log.md.
[Collection(PowerLoomCollection.Name)]
public sealed class WwwRecordsTests(PowerLoomHost host)
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);
    private static readonly string Url = $"/api/vaults/{PowerLoomHost.Vault}/www-records";

    [Fact]
    public async Task A_created_record_is_stored_and_logged_and_a_bad_kind_is_refused()
    {
        await File.WriteAllTextAsync(Path.Combine(host.VaultRoot, "www-log.md"), WwwLogTests.EmptyLog);
        CreatedWwwRecord? created = null;

        var request = Record("notice", "The chat noticed a stale note") with { Context = new RecordWorkContext(ChatId: "codex-www", SessionId: "transport-www") };
        await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync((Func<IMessageContext, Task>)(async _ => created = await host.Host.PostJson(request, Url).Receive<CreatedWwwRecord>()));
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(Record("rant", "Not a kind")).ToUrl(Url);
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });

        var id = created!.Id;
        using var scope = host.Host.Services.CreateScope();
        var row = await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().WwwRecords.AsNoTracking().SingleAsync(record => record.Id == id);

        Assert.Equal((PowerLoomHost.Vault, "notice", "chat:test"), (row.Vault, row.Kind, row.Source));
        Assert.Contains("The chat noticed a stale note", await File.ReadAllTextAsync(Path.Combine(host.VaultRoot, "www-log.md")));
        Assert.Contains("codex-www", row.WorkContext);
        var log = await File.ReadAllTextAsync(Path.Combine(host.VaultRoot, "www-log.md"));
        Assert.Matches(@"- Created in: \d{4}-\d{2}-\d{2} · chat:codex-www", log);
        Assert.DoesNotContain("transport-www", log);
    }

    [Fact]
    public async Task An_update_changes_the_logged_record_and_refuses_an_unknown_id_or_an_empty_change()
    {
        var (log, recordId) = WwwLog.Append(WwwLogTests.EmptyLog, new WwwEntry("Stale", "notice", "pos", "Current", "Stale", "Agent", null, null, null, null), new DateOnly(2026, 10, 1));
        await File.WriteAllTextAsync(Path.Combine(host.VaultRoot, "www-log.md"), log);

        var updated = await host.Host.PostJson(new UpdateWwwRecordRequest(recordId, "resolved", AppliedAt: "AGENTS.md"), $"{Url}/update").Receive<UpdatedWwwRecord>();
        await RefusedAsync(new UpdateWwwRecordRequest("WWW-999", "resolved"), HttpStatusCode.NotFound);
        await RefusedAsync(new UpdateWwwRecordRequest(recordId), HttpStatusCode.BadRequest);

        var text = await File.ReadAllTextAsync(Path.Combine(host.VaultRoot, "www-log.md"));

        Assert.Equal(recordId, updated!.Id);
        Assert.Contains("- Applied at: AGENTS.md\n- Status: resolved", text);
        Assert.DoesNotContain("Updated: 2026-10-01", text);
    }

    private Task RefusedAsync(UpdateWwwRecordRequest request, HttpStatusCode status)
    {
        return host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl($"{Url}/update");
            scenario.StatusCodeShouldBe(status);
        });
    }

    private static CreateWwwRecordRequest Record(string kind, string title) => new(title, kind, "pos", "Notes stay current", "A note was stale", "Agent", null, null, null, null, "chat:test");
}
