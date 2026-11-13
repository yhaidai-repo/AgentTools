using System.Net;
using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Features.Docs.Facts.Models;
using PowerLoom.Features.Tasks.CloseItem.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Docs;

// An agent or a chat only proposes a fact: the user gets a question with Accept and Reject buttons, and the fact is written
// (with the next FACT-nnn) only after Accept.
[Collection(PowerLoomCollection.Name)]
public sealed class FactProposalTests(PowerLoomHost host)
{
    private const string VaultApi = $"/api/vaults/{PowerLoomHost.Vault}";
    private const string Project = "factp";

    private FakeVaultCapture Capture => host.Host.Services.GetRequiredService<FakeVaultCapture>();

    [Fact]
    public async Task A_proposal_is_a_question_with_two_buttons_and_writes_nothing_yet()
    {
        var claim = ClaimOf();
        var before = Capture.Added.Count;

        var proposed = await ProposeAsync(new ProposeFactRequest(Project, claim, "OrderArchiver.Run"));
        var item = await LoadAsync(proposed.ItemId);

        Assert.False(proposed.Existing);
        Assert.Equal((ItemKinds.Question, ItemStatus.Open, "human"), (item.Kind, item.Status, item.Assignee));
        Assert.Contains(claim, item.Body);
        Assert.Equal(["Accept", "Reject"], FormOptionsOf(item));
        Assert.Equal(claim, FactProposalItem.ProposalOf(item.Data)!.Claim);
        Assert.Equal(before, Capture.Added.Count);
    }

    [Fact]
    public async Task The_same_proposal_waiting_for_the_user_is_not_asked_twice()
    {
        var request = new ProposeFactRequest(Project, ClaimOf());

        var first = await ProposeAsync(request);
        var again = await ProposeAsync(request);

        Assert.True(again.Existing);
        Assert.Equal(first.ItemId, again.ItemId);
    }

    [Fact]
    public async Task Parallel_proposals_get_their_own_questions()
    {
        var requests = Enumerable.Range(0, 8).Select(_ => new ProposeFactRequest(Project, ClaimOf())).ToList();

        var proposed = await Task.WhenAll(requests.Select(ProposeAsync));

        Assert.Equal(8, proposed.Select(entry => entry.ItemId).Distinct().Count());
        Assert.All(proposed, entry => Assert.False(entry.Existing));
    }

    [Fact]
    public async Task Accept_writes_the_fact_with_the_default_period_and_says_which_fact_it_became()
    {
        var claim = ClaimOf();
        var proposed = await ProposeAsync(new ProposeFactRequest(Project, claim, "OrderArchiver.Run"));

        var closed = await AnswerAsync(proposed.ItemId, FactProposalItem.Accept);
        var written = Capture.Added.Single(entry => entry.Record.Title == claim);
        var item = await LoadAsync(proposed.ItemId);

        Assert.Equal("answered", closed.Status);
        Assert.Equal(("facts", Project, "OrderArchiver.Run", ""), (written.Record.Kind, written.Record.Project, written.Record.CheckedIn, written.Record.Text));
        Assert.Equal(RecheckIn(FactPeriod.DefaultDays), written.Record.RecheckAfter);
        Assert.Contains($"Recorded as {FakeVaultCapture.RecordId} in {Project}/{Project}-facts.md.", item.Resolution);
    }

    [Fact]
    public async Task A_period_in_the_proposal_overrides_the_vault_s_and_the_vault_s_overrides_ninety_days()
    {
        var (shorterClaim, vaultClaim) = (ClaimOf(), ClaimOf());
        var shorter = await ProposeAsync(new ProposeFactRequest(Project, shorterClaim, null, 30));
        var vaultDefault = await ProposeAsync(new ProposeFactRequest(Project, vaultClaim));

        await host.Host.PutJson(new FactSettings { RecheckDays = 45 }, $"{VaultApi}/fact-settings").Receive<FactSettings>();

        try
        {
            await AnswerAsync(shorter.ItemId, FactProposalItem.Accept);
            await AnswerAsync(vaultDefault.ItemId, FactProposalItem.Accept);
        }
        finally
        {
            await host.Host.PutJson(new FactSettings(), $"{VaultApi}/fact-settings").Receive<FactSettings>();
        }

        Assert.Equal(RecheckIn(30), RecheckOf(shorterClaim));
        Assert.Equal(RecheckIn(45), RecheckOf(vaultClaim));
    }

    [Fact]
    public async Task The_vault_s_period_is_read_back_and_a_period_out_of_range_is_refused()
    {
        var fresh = await host.Host.GetAsJson<FactSettings>($"{VaultApi}/fact-settings");

        await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new FactSettings { RecheckDays = 0 }).ToUrl($"{VaultApi}/fact-settings");
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });

        Assert.Equal(FactPeriod.DefaultDays, fresh!.RecheckDays);
    }

    [Fact]
    public async Task Reject_and_a_dismissal_write_nothing()
    {
        var rejected = await ProposeAsync(new ProposeFactRequest(Project, ClaimOf()));
        var dismissed = await ProposeAsync(new ProposeFactRequest(Project, ClaimOf()));
        var before = Capture.Added.Count;

        await AnswerAsync(rejected.ItemId, FactProposalItem.Reject);
        await DismissAsync(dismissed.ItemId);

        Assert.Equal(before, Capture.Added.Count);
        Assert.Equal((ItemStatus.Answered, ItemStatus.Dismissed), ((await LoadAsync(rejected.ItemId)).Status, (await LoadAsync(dismissed.ItemId)).Status));
    }

    [Fact]
    public async Task A_write_that_fails_leaves_the_question_open_to_answer_again()
    {
        var proposed = await ProposeAsync(new ProposeFactRequest(Project, "reject: the register is refused"));

        var refusal = await RefusedAsync(proposed.ItemId, FactProposalItem.Accept);

        Assert.Contains("The fact was not recorded", refusal);
        Assert.Equal(ItemStatus.Open, (await LoadAsync(proposed.ItemId)).Status);
    }

    [Theory]
    [InlineData("nope", "A claim", null, null)]
    [InlineData("factp", "", null, null)]
    [InlineData("factp", "Two\nlines", null, null)]
    [InlineData("factp", "# Heading", null, null)]
    [InlineData("factp", "A claim", "two\nlines", null)]
    [InlineData("factp", "A claim", null, 0)]
    [InlineData("factp", "A claim", null, 4000)]
    [InlineData("../factp", "A claim", null, null)]
    public async Task A_proposal_that_is_not_a_short_claim_for_a_project_is_refused_before_anything_is_asked(string project, string claim, string? checkedIn, int? days)
    {
        var before = await CountQuestionsAsync();

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new ProposeFactRequest(project, claim, checkedIn, days)).ToUrl($"{VaultApi}/fact-proposals");
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });

        Assert.Equal(before, await CountQuestionsAsync());
    }

    [Fact]
    public async Task The_same_proposal_made_at_once_is_one_question()
    {
        var request = new ProposeFactRequest(Project, ClaimOf());

        var proposed = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => ProposeAsync(request)));

        Assert.Single(proposed.Select(entry => entry.ItemId).Distinct());
        Assert.Equal(1, proposed.Count(entry => !entry.Existing));
    }

    [Fact]
    public async Task A_run_must_exist_and_belong_to_the_vault_and_a_known_run_is_kept_with_the_question()
    {
        var runId = await SeedRunAsync();
        var unknown = new ProposeFactRequest(Project, ClaimOf(), RunId: 987654321);
        var known = await ProposeAsync(new ProposeFactRequest(Project, ClaimOf(), RunId: runId));

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(unknown).ToUrl($"{VaultApi}/fact-proposals");
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });

        Assert.Equal(runId, (await LoadAsync(known.ItemId)).CreatedByRun);
    }

    [Fact]
    public async Task A_double_accept_writes_the_fact_once_and_the_second_answer_is_refused()
    {
        var claim = ClaimOf();
        var proposed = await ProposeAsync(new ProposeFactRequest(Project, claim));

        var statuses = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => AnswerStatusAsync(proposed.ItemId, FactProposalItem.Accept)));

        Assert.Equal(1, Capture.Added.Count(entry => entry.Record.Title == claim));
        Assert.Equal(1, statuses.Count(status => status == HttpStatusCode.OK));
        Assert.All(statuses.Where(status => status != HttpStatusCode.OK), status => Assert.Equal(HttpStatusCode.Conflict, status));
        Assert.Equal(ItemStatus.Answered, (await LoadAsync(proposed.ItemId)).Status);
    }

    [Fact]
    public async Task A_retry_after_the_item_is_answered_is_refused_and_writes_nothing_more()
    {
        var claim = ClaimOf();
        var proposed = await ProposeAsync(new ProposeFactRequest(Project, claim));

        await AnswerAsync(proposed.ItemId, FactProposalItem.Accept);
        var retry = await AnswerStatusAsync(proposed.ItemId, FactProposalItem.Accept);

        Assert.Equal(HttpStatusCode.Conflict, retry);
        Assert.Equal(1, Capture.Added.Count(entry => entry.Record.Title == claim));
    }

    [Fact]
    public async Task A_close_that_fails_after_the_write_keeps_the_fact_s_id_so_the_retry_closes_without_writing_again()
    {
        var claim = ClaimOf();
        var proposed = await ProposeAsync(new ProposeFactRequest(Project, claim));
        var request = new CloseItemRequest(proposed.ItemId, null, CloseDecision.Answer, null, false, new Dictionary<string, JsonElement> { [FactProposalItem.DecisionField] = JsonSerializer.SerializeToElement(FactProposalItem.Accept) });

        using (var failing = host.Host.Services.CreateScope())
        {
            var item = await failing.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.SingleAsync(row => row.Id == proposed.ItemId);
            var answers = failing.ServiceProvider.GetRequiredService<FactProposalAnswers>();

            await Assert.ThrowsAsync<InvalidOperationException>(() => answers.CloseAsync(item, request, () => throw new InvalidOperationException("the close broke"), CancellationToken.None));
        }

        var afterFailure = await LoadAsync(proposed.ItemId);

        Assert.Equal((ItemStatus.Open, FakeVaultCapture.RecordId), (afterFailure.Status, FactProposalItem.ProposalOf(afterFailure.Data)!.WrittenId));

        var retried = await AnswerAsync(proposed.ItemId, FactProposalItem.Accept);

        Assert.Equal("answered", retried.Status);
        Assert.Equal(1, Capture.Added.Count(entry => entry.Record.Title == claim));
        Assert.Contains($"Recorded as {FakeVaultCapture.RecordId} in {Project}/{Project}-facts.md.", (await LoadAsync(proposed.ItemId)).Resolution);
    }

    [Fact]
    public async Task The_fact_is_recorded_with_the_day_and_the_re_check_day_from_one_reading_of_the_clock()
    {
        var claim = ClaimOf();
        var proposed = await ProposeAsync(new ProposeFactRequest(Project, claim, null, 10));

        await AnswerAsync(proposed.ItemId, FactProposalItem.Accept);
        var record = Capture.Added.Single(entry => entry.Record.Title == claim).Record;
        var created = DateOnly.ParseExact(record.Date!, "yyyy-MM-dd");

        Assert.Equal(FactRecheckDates.Format(created.AddDays(10)), record.RecheckAfter);
    }

    private async Task<long> SeedRunAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var run = new AgentRun { Stage = "test", Outcome = RunOutcome.Running };

        db.AgentRuns.Add(run);
        await db.SaveChangesAsync();

        return run.Id;
    }

    private async Task<HttpStatusCode> AnswerStatusAsync(string itemId, string decision)
    {
        var answers = new Dictionary<string, JsonElement> { [FactProposalItem.DecisionField] = JsonSerializer.SerializeToElement(decision) };
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new CloseRequest(null, CloseDecision.Answer, null, false, false, answers)).ToUrl($"/api/items/{itemId}/close");
            scenario.IgnoreStatusCode();
        });

        return (HttpStatusCode)result.Context.Response.StatusCode;
    }

    private async Task<ProposedFact> ProposeAsync(ProposeFactRequest request)
    {
        Directory.CreateDirectory(Path.Combine(host.VaultRoot, Project));

        return (await host.Host.PostJson(request, $"{VaultApi}/fact-proposals").Receive<ProposedFact>())!;
    }

    private Task<ClosedItem> AnswerAsync(string itemId, string decision) => CloseAsync(itemId, CloseDecision.Answer, new() { [FactProposalItem.DecisionField] = JsonSerializer.SerializeToElement(decision) });

    private Task<ClosedItem> DismissAsync(string itemId) => CloseAsync(itemId, CloseDecision.Dismiss, null);

    private async Task<ClosedItem> CloseAsync(string itemId, CloseDecision decision, Dictionary<string, JsonElement>? answers) =>
        (await host.Host.PostJson(new CloseRequest(null, decision, null, false, false, answers), $"/api/items/{itemId}/close").Receive<ClosedItem>())!;

    private async Task<string> RefusedAsync(string itemId, string decision)
    {
        var answers = new Dictionary<string, JsonElement> { [FactProposalItem.DecisionField] = JsonSerializer.SerializeToElement(decision) };
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new CloseRequest(null, CloseDecision.Answer, null, false, false, answers)).ToUrl($"/api/items/{itemId}/close");
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });

        using var problem = JsonDocument.Parse(await result.ReadAsTextAsync());

        return problem.RootElement.GetProperty("detail").GetString()!;
    }

    private string RecheckOf(string claim) => Capture.Added.Single(entry => entry.Record.Title == claim).Record.RecheckAfter!;

    private static string RecheckIn(int days) => FactRecheckDates.Format(DateOnly.FromDateTime(DateTime.UtcNow).AddDays(days));

    private static string ClaimOf() => $"Claim {Guid.NewGuid():N}";

    private static string[] FormOptionsOf(LocalItem item) =>
        JsonDocument.Parse(item.Data!).RootElement.GetProperty("form").GetProperty("fields")[0].GetProperty("options").EnumerateArray().Select(option => option.GetString()!).ToArray();

    private async Task<LocalItem> LoadAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }

    private async Task<int> CountQuestionsAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.CountAsync(item => item.Kind == ItemKinds.Question && item.Vault == PowerLoomHost.Vault);
    }
}
