using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Contracts;
using PowerLoom.Features.Flows.Mail;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Api.Tests.Mail;

// The New mail filter (plan AD): how a mail matches it, and what the flow's trigger setting keeps.
[Collection(PowerLoomCollection.Name)]
public sealed class MailTriggerFilterTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Agent = "mail-filter-agent";

    public Task InitializeAsync() => WithDbAsync(db => db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Agent}, {JsonSerializer.Serialize(new { id = Agent, label = Agent, enabled = false, handles = new[] { "planning" } })}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition"));

    public Task DisposeAsync()
    {
        return WithDbAsync(async db =>
        {
            await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Agent}");
            await db.Flows.Where(flow => flow.Name.StartsWith("Mail filter ")).ExecuteDeleteAsync();
        });
    }

    [Theory]
    [InlineData("billing@vendor.test", "billing@vendor.test", true)]
    [InlineData("Billing@Vendor.Test", "billing@vendor.test", true)]
    [InlineData("billing@vendor.test", "ops@vendor.test", false)]
    [InlineData("billing@vendor.test", "billing@mail.vendor.test", false)]
    [InlineData("vendor.test", "ops@vendor.test", true)]
    [InlineData("vendor.test", "ops@mail.vendor.test", true)]
    [InlineData("@vendor.test", "ops@vendor.test", true)]
    [InlineData("vendor.test", "ops@notvendor.test", false)]
    [InlineData("vendor.test", "vendor.test@other.test", false)]
    public void A_sender_filter_is_an_address_or_a_domain(string wanted, string sender, bool expected)
    {
        Assert.Equal(expected, MailFilterMatcher.Matches(new MailTriggerFilter(wanted, null), "mbx-1", sender, "any subject", "unknown"));
    }

    [Theory]
    [InlineData("invoice", "Your INVOICE is ready", true)]
    [InlineData("Invoice", "monthly invoices", true)]
    [InlineData("invoice", "receipt", false)]
    public void A_subject_filter_is_a_case_insensitive_contains(string wanted, string subject, bool expected)
    {
        Assert.Equal(expected, MailFilterMatcher.Matches(new MailTriggerFilter(null, wanted), "mbx-1", "a@vendor.test", subject, "unknown"));
    }

    [Theory]
    [InlineData("vendor.test", "overdue", "a@vendor.test", "Invoice overdue", true)]
    [InlineData("vendor.test", "overdue", "a@other.test", "Invoice overdue", false)]
    [InlineData("vendor.test", "overdue", "a@vendor.test", "Invoice", false)]
    public void When_both_are_set_both_must_match(string sender, string subject, string from, string mailSubject, bool expected)
    {
        Assert.Equal(expected, MailFilterMatcher.Matches(new MailTriggerFilter(sender, subject), "mbx-1", from, mailSubject, "unknown"));
    }

    [Theory]
    [InlineData("mbx-1", "mbx-1", true)]
    [InlineData("mbx-1", "mbx-2", false)]
    [InlineData(null, "mbx-2", true)]
    [InlineData("  ", "mbx-2", true)]
    public void A_filter_may_name_one_mailbox_and_otherwise_reads_any(string? wanted, string mailbox, bool expected)
    {
        Assert.Equal(expected, MailFilterMatcher.Matches(new MailTriggerFilter("vendor.test", null, null, wanted), mailbox, "a@vendor.test", "any", "unknown"));
    }

    [Fact]
    public void The_stored_filter_keeps_its_four_settings_and_not_the_computed_IsEmpty()
    {
        var stored = MailFilterJson.Serialize(new MailTriggerFilter("vendor.test", "invoice", true, "mbx-1"));

        Assert.Equal("""{"sender":"vendor.test","subject":"invoice","requireDmarcPass":true,"mailbox":"mbx-1"}""", stored);
        Assert.Equal(new MailTriggerFilter("vendor.test", "invoice", true, "mbx-1"), MailFilterJson.Parse(stored));
        Assert.Equal(new MailTriggerFilter("a.test"), MailFilterJson.Parse("""{"sender":"a.test","isEmpty":false}"""));
    }

    [Fact]
    public void A_mailbox_alone_is_no_condition()
    {
        Assert.False(MailFilterMatcher.Matches(new MailTriggerFilter(null, null, null, "mbx-1"), "mbx-1", "a@vendor.test", "any", "pass"));
    }

    [Theory]
    [InlineData(null, null)]
    [InlineData("", "  ")]
    public void An_empty_filter_matches_nothing(string? sender, string? subject)
    {
        Assert.False(MailFilterMatcher.Matches(new MailTriggerFilter(sender, subject), "mbx-1", "a@vendor.test", "anything", "pass"));
    }

    [Theory]
    [InlineData("pass", true)]
    [InlineData("fail", false)]
    [InlineData("none", false)]
    [InlineData("unknown", false)]
    public void A_filter_that_requires_dmarc_pass_needs_the_verdict_pass(string dmarc, bool expected)
    {
        Assert.Equal(expected, MailFilterMatcher.Matches(new MailTriggerFilter("vendor.test", null, true), "mbx-1", "a@vendor.test", "any", dmarc));
        Assert.True(MailFilterMatcher.Matches(new MailTriggerFilter("vendor.test", null, false), "mbx-1", "a@vendor.test", "any", dmarc));
    }

    [Fact]
    public async Task The_filter_is_part_of_the_flows_trigger_setting_and_is_kept_until_the_trigger_changes()
    {
        var created = await SaveAsync(null, "Mail filter one", FlowTriggers.NewMail, new MailTriggerFilter("  vendor.test ", " Invoice ", true, " mbx-1 "));

        Assert.Equal(new MailTriggerFilter("vendor.test", "Invoice", true, "mbx-1"), created.TriggerFilter);

        // Left out, the flow keeps trigger and filter.
        var kept = await SaveAsync(created.Id, "Mail filter one", null, null);
        // A new filter replaces the old one as a whole.
        var changed = await SaveAsync(created.Id, "Mail filter one", FlowTriggers.NewMail, new MailTriggerFilter(null, "receipt"));
        var moved = await SaveAsync(created.Id, "Mail filter one", FlowTriggers.NewPbi, null);

        Assert.Equal((FlowTriggers.NewMail, new MailTriggerFilter("vendor.test", "Invoice", true, "mbx-1")), (kept.Trigger, kept.TriggerFilter));
        Assert.Equal(new MailTriggerFilter(null, "receipt"), changed.TriggerFilter);
        Assert.Equal((FlowTriggers.NewPbi, (MailTriggerFilter?)null), (moved.Trigger, moved.TriggerFilter));
        Assert.Null(await StoredFilterAsync(created.Id));
    }

    [Fact]
    public async Task A_new_mail_flow_needs_a_sender_or_a_subject_and_a_sender_that_is_an_address_or_a_domain()
    {
        Assert.Contains("needs a sender", await RefusedAsync("Mail filter two", FlowTriggers.NewMail, null));
        Assert.Contains("needs a sender", await RefusedAsync("Mail filter three", FlowTriggers.NewMail, new MailTriggerFilter("  ", "")));
        Assert.Contains("isn't an address", await RefusedAsync("Mail filter four", FlowTriggers.NewMail, new MailTriggerFilter("two words", null)));
        Assert.Contains("isn't an address", await RefusedAsync("Mail filter five", FlowTriggers.NewMail, new MailTriggerFilter("a@b@c.test", null)));
    }

    private async Task<string?> StoredFilterAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Flows.AsNoTracking().Where(flow => flow.Id == id).Select(flow => flow.TriggerFilter).SingleAsync();
    }

    private async Task<SavedFlow> SaveAsync(string? id, string name, string? trigger, MailTriggerFilter? filter)
    {
        return (await host.Host.PutJson(Input(id, name, trigger, filter), "/api/flows").Receive<SavedFlow>())!;
    }

    private async Task<string> RefusedAsync(string name, string trigger, MailTriggerFilter? filter)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(Input(null, name, trigger, filter)).ToUrl("/api/flows");
            scenario.StatusCodeShouldBe(400);
        });

        return await result.ReadAsTextAsync();
    }

    private static FlowInput Input(string? id, string name, string? trigger, MailTriggerFilter? filter)
    {
        var node = new FlowNodeInput("start", "agent", Agent, "planning", "{kind}", 1, new FlowPosition(0, 0));

        return new FlowInput(id, PowerLoomHost.Vault, name, new FlowDefinitionInput([node], []), trigger, null, filter);
    }

    private async Task WithDbAsync(Func<PowerLoomDbContext, Task> action)
    {
        using var scope = host.Host.Services.CreateScope();

        await action(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }
}
