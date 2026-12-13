using System.Collections.Concurrent;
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

// An agent or a chat only proposes a fact: the user gets a question with a button per register and Reject, and the record is written
// (with the next FACT-, KI- or OQ-nnn) only after a register button. An older question's Accept still means a fact. A claim that says the
// same as a proposal still waiting (the real pair Q-042 and Q-045) is refused with that proposal's id, and answering one closes the
// duplicates already open.
[Collection(PowerLoomCollection.Name)]
public sealed class FactProposalTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string VaultApi = $"/api/vaults/{PowerLoomHost.Vault}";
    private const string Project = "factp";
    private const string OtherVault = "fact-proposals-other-vault";
    private const string Q042 = "PVS Verification deltas don't read HmoInfo.IsExpired; its readers are the Facade (MedicareResponseClientServiceBase captions and ActiveInsurancePlanMessages) and the AutoMapper map to the public API";
    private const string Q045 = "PVS Medicare HMO deltas don't read HmoInfo.IsExpired: no code in PVS.BLL.MainLogic references IsExpired on insurance rows";
    private const string SameSymbolOtherClaim = "HmoInfo.IsExpired is set by the importer from the HMO feed when the plan end date passes";
    private static readonly string FactButton = ProposalKinds.ButtonOf(ProposalKinds.Fact);
    private static readonly string IssueButton = ProposalKinds.ButtonOf(ProposalKinds.KnownIssue);

    private readonly ConcurrentBag<string> created = [];

    private FakeVaultCapture Capture => host.Host.Services.GetRequiredService<FakeVaultCapture>();

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var ids = created.Distinct().ToList();

        await db.StatusHistories.Where(history => history.EntityKind == EntityKind.Item && ids.Contains(history.EntityId)).ExecuteDeleteAsync();
        await db.LocalItems.Where(item => ids.Contains(item.Id)).ExecuteDeleteAsync();
        await db.Vaults.Where(vault => vault.Name == OtherVault).ExecuteDeleteAsync();
    }

    [Fact]
    public async Task A_proposal_is_a_question_with_a_button_per_register_and_reject_and_writes_nothing_yet()
    {
        var claim = ClaimOf();
        var before = Capture.Added.Count;

        var proposed = await ProposeAsync(new ProposeFactRequest(Project, claim, "OrderArchiver.Run"));
        var item = await LoadAsync(proposed.ItemId);

        Assert.False(proposed.Existing);
        Assert.Equal((ItemKinds.Question, ItemStatus.Open, "human"), (item.Kind, item.Status, item.Assignee));
        Assert.Contains(claim, item.Body);
        Assert.Equal(["Add as fact", "Add as known issue", "Add as open question", "Reject"], FormOptionsOf(item));
        Assert.Equal("Add as fact", RecommendedOf(item));
        Assert.Equal(claim, FactProposalItem.ProposalOf(item.Data)!.Claim);
        Assert.DoesNotContain("adds it to", item.Body);
        Assert.DoesNotContain("Reject writes nothing", item.Body);
        Assert.False(JsonDocument.Parse(item.Data!).RootElement.TryGetProperty("why", out _));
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

        var proposed = await Task.WhenAll(requests.Select(request => ProposeAsync(request)));

        Assert.Equal(8, proposed.Select(entry => entry.ItemId).Distinct().Count());
        Assert.All(proposed, entry => Assert.False(entry.Existing));
    }

    [Fact]
    public async Task Accept_writes_the_fact_with_the_default_period_and_says_which_fact_it_became()
    {
        var claim = ClaimOf();
        var proposed = await ProposeAsync(new ProposeFactRequest(Project, claim, "OrderArchiver.Run"));

        var closed = await AnswerAsync(proposed.ItemId, FactButton);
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
            await AnswerAsync(shorter.ItemId, FactButton);
            await AnswerAsync(vaultDefault.ItemId, FactButton);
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

        var refusal = await RefusedAsync(proposed.ItemId, FactButton);

        Assert.Contains("The record was not added", refusal);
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

        var statuses = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => AnswerStatusAsync(proposed.ItemId, FactButton)));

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

        await AnswerAsync(proposed.ItemId, FactButton);
        var retry = await AnswerStatusAsync(proposed.ItemId, FactButton);

        Assert.Equal(HttpStatusCode.Conflict, retry);
        Assert.Equal(1, Capture.Added.Count(entry => entry.Record.Title == claim));
    }

    [Fact]
    public async Task A_close_that_fails_after_the_write_keeps_the_fact_s_id_so_the_retry_closes_without_writing_again()
    {
        var claim = ClaimOf();
        var proposed = await ProposeAsync(new ProposeFactRequest(Project, claim));
        var request = new CloseItemRequest(proposed.ItemId, null, CloseDecision.Answer, null, false, new Dictionary<string, JsonElement> { [FactProposalItem.DecisionField] = JsonSerializer.SerializeToElement(FactButton) });

        using (var failing = host.Host.Services.CreateScope())
        {
            var item = await failing.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.SingleAsync(row => row.Id == proposed.ItemId);
            var answers = failing.ServiceProvider.GetRequiredService<FactProposalAnswers>();

            await Assert.ThrowsAsync<InvalidOperationException>(() => answers.CloseAsync(item, request, () => throw new InvalidOperationException("the close broke"), CancellationToken.None));
        }

        var afterFailure = await LoadAsync(proposed.ItemId);

        Assert.Equal((ItemStatus.Open, FakeVaultCapture.RecordId), (afterFailure.Status, FactProposalItem.ProposalOf(afterFailure.Data)!.WrittenId));

        var retried = await AnswerAsync(proposed.ItemId, FactButton);

        Assert.Equal("answered", retried.Status);
        Assert.Equal(1, Capture.Added.Count(entry => entry.Record.Title == claim));
        Assert.Contains($"Recorded as {FakeVaultCapture.RecordId} in {Project}/{Project}-facts.md.", (await LoadAsync(proposed.ItemId)).Resolution);
    }

    [Fact]
    public async Task The_fact_is_recorded_with_the_day_and_the_re_check_day_from_one_reading_of_the_clock()
    {
        var claim = ClaimOf();
        var proposed = await ProposeAsync(new ProposeFactRequest(Project, claim, null, 10));

        await AnswerAsync(proposed.ItemId, FactButton);
        var record = Capture.Added.Single(entry => entry.Record.Title == claim).Record;
        var created = DateOnly.ParseExact(record.Date!, "yyyy-MM-dd");

        Assert.Equal(FactRecheckDates.Format(created.AddDays(10)), record.RecheckAfter);
    }

    [Theory]
    [InlineData(ProposalKinds.KnownIssue, "Add as known issue")]
    [InlineData(ProposalKinds.OpenQuestion, "Add as open question")]
    public async Task The_recommended_register_is_the_first_button_and_the_recommendation(string kind, string recommended)
    {
        var proposed = await ProposeAsync(new ProposeFactRequest(Project, ClaimOf(), Kind: kind));
        var item = await LoadAsync(proposed.ItemId);

        Assert.Equal(recommended, FormOptionsOf(item)[0]);
        Assert.Equal("Reject", FormOptionsOf(item)[^1]);
        Assert.Equal(recommended, RecommendedOf(item));
        Assert.Equal(4, FormOptionsOf(item).Distinct().Count());
        Assert.StartsWith(kind == ProposalKinds.KnownIssue ? "Known issue for" : "Open question for", item.Title);
    }

    [Fact]
    public async Task A_kind_that_is_no_register_is_refused_before_anything_is_asked()
    {
        var before = await CountQuestionsAsync();

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new ProposeFactRequest(Project, ClaimOf(), Kind: "bug")).ToUrl($"{VaultApi}/fact-proposals");
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });

        Assert.Equal(before, await CountQuestionsAsync());
    }

    [Theory]
    [InlineData("issues", "Add as known issue", "known-issues")]
    [InlineData("questions", "Add as open question", "open-questions")]
    public async Task Choosing_a_known_issue_or_open_question_writes_it_to_that_register_with_the_place_as_evidence(string captureKind, string button, string register)
    {
        var claim = ClaimOf();
        var proposed = await ProposeAsync(new ProposeFactRequest(Project, claim, "OrderArchiver.Run"));

        var closed = await AnswerAsync(proposed.ItemId, button);
        var written = Capture.Added.Single(entry => entry.Record.Title == claim).Record;
        var item = await LoadAsync(proposed.ItemId);

        Assert.Equal("answered", closed.Status);
        Assert.Equal((captureKind, Project, null, null), (written.Kind, written.Project, written.RecheckAfter, written.Date));
        Assert.Contains(claim, written.Text);
        Assert.Contains("**Evidence:** OrderArchiver.Run", written.Text);
        Assert.Contains($"Recorded as {FakeVaultCapture.RecordId} in {Project}/{Project}-{register}.md.", item.Resolution);
    }

    [Fact]
    public async Task A_choice_other_than_the_recommendation_is_written_where_the_user_chose()
    {
        var claim = ClaimOf();
        var proposed = await ProposeAsync(new ProposeFactRequest(Project, claim, Kind: ProposalKinds.KnownIssue));

        await AnswerAsync(proposed.ItemId, FactButton);

        Assert.Equal("facts", Capture.Added.Single(entry => entry.Record.Title == claim).Record.Kind);
    }

    [Fact]
    public async Task A_question_made_before_kinds_existed_still_answers_Accept_as_a_fact()
    {
        var claim = ClaimOf();
        var proposed = await ProposeAsync(new ProposeFactRequest(Project, claim));

        await MakeLegacyAsync(proposed.ItemId);
        await AnswerAsync(proposed.ItemId, FactProposalItem.Accept);

        var written = Capture.Added.Single(entry => entry.Record.Title == claim).Record;

        Assert.Equal("facts", written.Kind);
        Assert.NotNull(written.RecheckAfter);
        Assert.Contains($"in {Project}/{Project}-facts.md.", (await LoadAsync(proposed.ItemId)).Resolution);
    }

    [Fact]
    public async Task A_legacy_question_still_rejects_and_writes_nothing()
    {
        var claim = ClaimOf();
        var proposed = await ProposeAsync(new ProposeFactRequest(Project, claim));

        await MakeLegacyAsync(proposed.ItemId);
        await AnswerAsync(proposed.ItemId, FactProposalItem.Reject);

        Assert.DoesNotContain(Capture.Added, entry => entry.Record.Title == claim);
    }

    [Fact]
    public async Task Only_an_answer_that_names_a_register_writes_anything()
    {
        var dismissed = await ProposeAsync(new ProposeFactRequest(Project, ClaimOf()));
        var unknown = await ProposeAsync(new ProposeFactRequest(Project, ClaimOf()));
        var before = Capture.Added.Count;

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new CloseRequest(null, CloseDecision.Dismiss, "not needed", false, false, new() { [FactProposalItem.DecisionField] = JsonSerializer.SerializeToElement(FactButton) })).ToUrl($"/api/items/{dismissed.ItemId}/close");
            scenario.WithRequestHeader(FactProposalGuard.ActorHeader, FactProposalGuard.Person);
            scenario.IgnoreStatusCode();
        });
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new CloseRequest(null, CloseDecision.Answer, null, false, false, new() { [FactProposalItem.DecisionField] = JsonSerializer.SerializeToElement("Add as rumour") })).ToUrl($"/api/items/{unknown.ItemId}/close");
            scenario.WithRequestHeader(FactProposalGuard.ActorHeader, FactProposalGuard.Person);
            scenario.IgnoreStatusCode();
        });

        Assert.Equal(before, Capture.Added.Count);
        Assert.Equal((ItemStatus.Dismissed, ItemStatus.Open), ((await LoadAsync(dismissed.ItemId)).Status, (await LoadAsync(unknown.ItemId)).Status));
    }

    [Fact]
    public async Task A_proposal_of_any_kind_keeps_the_fact_key_that_stops_it_blocking_the_pbi()
    {
        var proposed = await ProposeAsync(new ProposeFactRequest(Project, ClaimOf(), Kind: ProposalKinds.KnownIssue));
        var data = JsonDocument.Parse((await LoadAsync(proposed.ItemId)).Data!).RootElement;

        Assert.True(data.TryGetProperty(PowerLoom.Domain.Tasks.ItemData.FactProposalKey, out _));
    }

    [Fact]
    public async Task The_same_claim_waiting_as_another_kind_is_not_asked_twice()
    {
        var claim = ClaimOf();

        var first = await ProposeAsync(new ProposeFactRequest(Project, claim, Kind: ProposalKinds.KnownIssue));
        var again = await ProposeAsync(new ProposeFactRequest(Project, claim));

        Assert.True(again.Existing);
        Assert.Equal(first.ItemId, again.ItemId);
    }

    [Theory]
    [InlineData(null, CloseDecision.Answer)]
    [InlineData("chat:codex", CloseDecision.Answer)]
    [InlineData("chat:codex", CloseDecision.Dismiss)]
    [InlineData("agent", CloseDecision.Answer)]
    [InlineData("agent", CloseDecision.Dismiss)]
    public async Task A_chat_an_agent_or_a_caller_that_names_nobody_cannot_close_a_proposal_and_nothing_is_written(string? actor, CloseDecision decision)
    {
        var proposed = await ProposeAsync(new ProposeFactRequest(Project, ClaimOf()));
        var before = Capture.Added.Count;

        var status = await CloseAsActorAsync(proposed.ItemId, decision, actor);

        Assert.Equal(HttpStatusCode.Forbidden, status);
        Assert.Equal(before, Capture.Added.Count);
        Assert.Equal(ItemStatus.Open, (await LoadAsync(proposed.ItemId)).Status);
    }

    [Fact]
    public async Task A_refused_close_points_the_chat_to_register_add_and_a_dry_run_is_refused_too()
    {
        var proposed = await ProposeAsync(new ProposeFactRequest(Project, ClaimOf()));
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new CloseRequest(null, CloseDecision.Answer, null, false, true, new() { [FactProposalItem.DecisionField] = JsonSerializer.SerializeToElement(FactButton) })).ToUrl($"/api/items/{proposed.ItemId}/close");
            scenario.WithRequestHeader(FactProposalGuard.ActorHeader, "chat:codex");
            scenario.StatusCodeShouldBe(HttpStatusCode.Forbidden);
        });

        Assert.Contains("register_add", await result.ReadAsTextAsync());
    }

    [Fact]
    public async Task A_retry_with_another_choice_names_the_register_that_was_written()
    {
        var claim = ClaimOf();
        var proposed = await ProposeAsync(new ProposeFactRequest(Project, claim));
        var request = new CloseItemRequest(proposed.ItemId, null, CloseDecision.Answer, null, false, new Dictionary<string, JsonElement> { [FactProposalItem.DecisionField] = JsonSerializer.SerializeToElement(IssueButton) });

        using (var failing = host.Host.Services.CreateScope())
        {
            var item = await failing.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.SingleAsync(row => row.Id == proposed.ItemId);
            var answers = failing.ServiceProvider.GetRequiredService<FactProposalAnswers>();

            await Assert.ThrowsAsync<InvalidOperationException>(() => answers.CloseAsync(item, request, () => throw new InvalidOperationException("the close broke"), CancellationToken.None));
        }

        await AnswerAsync(proposed.ItemId, FactButton);

        Assert.Equal(1, Capture.Added.Count(entry => entry.Record.Title == claim));
        Assert.Contains($"in {Project}/{Project}-known-issues.md.", (await LoadAsync(proposed.ItemId)).Resolution);
    }

    [Fact]
    public async Task A_reworded_claim_of_a_waiting_proposal_is_refused_with_the_waiting_one_s_id()
    {
        var project = ProjectOf();
        var first = await ProposeAsync(new ProposeFactRequest(project, Q042));
        var before = await CountQuestionsAsync();

        var again = await ProposeAsync(new ProposeFactRequest(project, Q045));

        Assert.Equal((first.ItemId, true), (again.ItemId, again.Existing));
        Assert.Equal(before, await CountQuestionsAsync());
    }

    [Fact]
    public async Task A_different_claim_about_the_same_symbol_is_asked_as_its_own_proposal()
    {
        var project = ProjectOf();
        var first = await ProposeAsync(new ProposeFactRequest(project, Q042));

        var other = await ProposeAsync(new ProposeFactRequest(project, SameSymbolOtherClaim));

        Assert.False(other.Existing);
        Assert.NotEqual(first.ItemId, other.ItemId);
    }

    [Fact]
    public async Task The_same_claim_in_another_project_or_another_vault_is_asked_again()
    {
        var project = ProjectOf();
        var first = await ProposeAsync(new ProposeFactRequest(project, Q042));
        await EnsureOtherVaultAsync();

        var otherProject = await ProposeAsync(new ProposeFactRequest(ProjectOf(), Q045));
        var otherVault = await ProposeAsync(new ProposeFactRequest(project, Q045), OtherVault);

        Assert.Equal(3, new[] { first.ItemId, otherProject.ItemId, otherVault.ItemId }.Distinct().Count());
        Assert.False(otherProject.Existing || otherVault.Existing);
    }

    [Fact]
    public async Task An_answered_proposal_does_not_match_a_new_claim()
    {
        var project = ProjectOf();
        var first = await ProposeAsync(new ProposeFactRequest(project, Q042));

        await AnswerAsync(first.ItemId, FactProposalItem.Reject);
        var again = await ProposeAsync(new ProposeFactRequest(project, Q045));

        Assert.False(again.Existing);
        Assert.NotEqual(first.ItemId, again.ItemId);
    }

    [Fact]
    public async Task Reworded_claims_proposed_at_once_are_one_question()
    {
        var project = ProjectOf();

        var proposed = await Task.WhenAll(Enumerable.Range(0, 8).Select(index => ProposeAsync(new ProposeFactRequest(project, index % 2 == 0 ? Q042 : Q045))));

        Assert.Single(proposed.Select(entry => entry.ItemId).Distinct());
        Assert.Equal(1, proposed.Count(entry => !entry.Existing));
    }

    [Fact]
    public async Task Answering_a_proposal_closes_the_open_duplicates_with_the_same_choice_and_writes_one_record()
    {
        var project = ProjectOf();
        var answered = await ProposeAsync(new ProposeFactRequest(project, Q042));
        var duplicate = await SeedDuplicateAsync(project, Q045);
        var other = await ProposeAsync(new ProposeFactRequest(project, SameSymbolOtherClaim));

        await AnswerAsync(answered.ItemId, IssueButton);
        var closed = await LoadAsync(duplicate);

        Assert.Equal(ItemStatus.Answered, closed.Status);
        Assert.Equal($"Same as {answered.ItemId}: {IssueButton}.", closed.Resolution);
        Assert.Equal(answered.ItemId, FactProposalItem.ProposalOf(closed.Data)!.DuplicateOf);
        Assert.Equal(ItemStatus.Open, (await LoadAsync(other.ItemId)).Status);
        Assert.Equal(1, Capture.Added.Count(entry => entry.Record.Title == Q042));
        Assert.DoesNotContain(Capture.Added, entry => entry.Record.Title == Q045);
    }

    [Fact]
    public async Task Reject_closes_the_open_duplicates_as_rejected_and_writes_nothing()
    {
        var project = ProjectOf();
        var answered = await ProposeAsync(new ProposeFactRequest(project, Q042));
        var duplicate = await SeedDuplicateAsync(project, Q045);
        var before = Capture.Added.Count;

        await AnswerAsync(answered.ItemId, FactProposalItem.Reject);
        var closed = await LoadAsync(duplicate);

        Assert.Equal((ItemStatus.Answered, $"Same as {answered.ItemId}: Reject."), (closed.Status, closed.Resolution));
        Assert.Equal(before, Capture.Added.Count);
    }

    [Fact]
    public async Task A_dismissal_closes_the_open_duplicates_as_dismissed()
    {
        var project = ProjectOf();
        var dismissed = await ProposeAsync(new ProposeFactRequest(project, Q042));
        var duplicate = await SeedDuplicateAsync(project, Q045);

        await DismissAsync(dismissed.ItemId);
        var closed = await LoadAsync(duplicate);

        Assert.Equal((ItemStatus.Dismissed, $"Same as {dismissed.ItemId}: dismissed."), (closed.Status, closed.Resolution));
    }

    [Fact]
    public async Task An_open_duplicate_in_another_project_stays_open_when_a_proposal_is_answered()
    {
        var answered = await ProposeAsync(new ProposeFactRequest(ProjectOf(), Q042));
        var elsewhere = await SeedDuplicateAsync(ProjectOf(), Q045);

        await AnswerAsync(answered.ItemId, FactProposalItem.Reject);

        Assert.Equal(ItemStatus.Open, (await LoadAsync(elsewhere)).Status);
    }

    private async Task<string> SeedDuplicateAsync(string project, string claim)
    {
        var seeded = await ProposeAsync(new ProposeFactRequest(project, ClaimOf()));
        var request = new ProposeFactRequest(project, claim);

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var item = await db.LocalItems.SingleAsync(row => row.Id == seeded.ItemId);

        item.Title = FactProposalItem.TitleOf(request);
        item.Body = FactProposalItem.BodyOf(request);
        item.Data = FactProposalItem.DataOf(request);

        await db.SaveChangesAsync();

        return seeded.ItemId;
    }

    private async Task EnsureOtherVaultAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        if (!await db.Vaults.AnyAsync(vault => vault.Name == OtherVault))
            db.Vaults.Add(new Vault { Name = OtherVault, Features = "{}" });

        await db.SaveChangesAsync();
    }

    private static string ProjectOf() => $"p53-{Guid.NewGuid():N}"[..16];

    private async Task MakeLegacyAsync(string itemId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var item = await db.LocalItems.SingleAsync(row => row.Id == itemId);
        var root = System.Text.Json.Nodes.JsonNode.Parse(item.Data!)!.AsObject();
        var options = new System.Text.Json.Nodes.JsonArray(FactProposalItem.Accept, FactProposalItem.Reject);

        root["options"] = options.DeepClone();
        root.Remove("recommended");
        root["form"]!["fields"]![0]!["options"] = options.DeepClone();
        root["fact"]!.AsObject().Remove("kind");
        item.Data = root.ToJsonString();

        await db.SaveChangesAsync();
    }

    private static string? RecommendedOf(LocalItem item) => JsonDocument.Parse(item.Data!).RootElement.GetProperty("recommended").GetString();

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
            scenario.WithRequestHeader(FactProposalGuard.ActorHeader, FactProposalGuard.Person);
            scenario.IgnoreStatusCode();
        });

        return (HttpStatusCode)result.Context.Response.StatusCode;
    }

    private async Task<ProposedFact> ProposeAsync(ProposeFactRequest request, string vault = PowerLoomHost.Vault)
    {
        Directory.CreateDirectory(Path.Combine(host.VaultsRoot, vault, request.Project));

        var proposed = (await host.Host.PostJson(request, $"/api/vaults/{vault}/fact-proposals").Receive<ProposedFact>())!;

        created.Add(proposed.ItemId);

        return proposed;
    }

    private Task<ClosedItem> AnswerAsync(string itemId, string decision) => CloseAsync(itemId, CloseDecision.Answer, new() { [FactProposalItem.DecisionField] = JsonSerializer.SerializeToElement(decision) });

    private Task<ClosedItem> DismissAsync(string itemId) => CloseAsync(itemId, CloseDecision.Dismiss, null);

    private async Task<ClosedItem> CloseAsync(string itemId, CloseDecision decision, Dictionary<string, JsonElement>? answers)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new CloseRequest(null, decision, null, false, false, answers)).ToUrl($"/api/items/{itemId}/close");
            scenario.WithRequestHeader(FactProposalGuard.ActorHeader, FactProposalGuard.Person);
        });

        return (await result.ReadAsJsonAsync<ClosedItem>())!;
    }

    private async Task<HttpStatusCode> CloseAsActorAsync(string itemId, CloseDecision decision, string? actor)
    {
        var answers = decision == CloseDecision.Answer ? new Dictionary<string, JsonElement> { [FactProposalItem.DecisionField] = JsonSerializer.SerializeToElement(IssueButton) } : null;
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new CloseRequest(null, decision, null, false, false, answers)).ToUrl($"/api/items/{itemId}/close");

            if (actor is not null)
                scenario.WithRequestHeader(FactProposalGuard.ActorHeader, actor);

            scenario.IgnoreStatusCode();
        });

        return (HttpStatusCode)result.Context.Response.StatusCode;
    }

    private async Task<string> RefusedAsync(string itemId, string decision)
    {
        var answers = new Dictionary<string, JsonElement> { [FactProposalItem.DecisionField] = JsonSerializer.SerializeToElement(decision) };
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new CloseRequest(null, CloseDecision.Answer, null, false, false, answers)).ToUrl($"/api/items/{itemId}/close");
            scenario.WithRequestHeader(FactProposalGuard.ActorHeader, FactProposalGuard.Person);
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
