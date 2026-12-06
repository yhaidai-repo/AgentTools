using Alba;
using PowerLoom.Features.Docs.TestCases;
using PowerLoom.Features.Docs.TestCases.Models;

namespace PowerLoom.Api.Tests.Docs;

// What a person or a chat changes in a repo's test cases (design 2026-12-03), all through PowerLoom's API under the repo's id lock: a case
// added Active by hand with the next id (or merged into the same active case), edited with its change on the status line, approved from Draft,
// retired as replaced or on its own; a missing or retired case is refused and nothing is written.
[Collection(PowerLoomCollection.Name)]
public sealed class TestCaseChangesTests(PowerLoomHost host)
{
    private const string FeatureNote = "tc-changes/feature.md";

    private static readonly string Today = DateOnly.FromDateTime(DateTime.UtcNow).ToString("yyyy-MM-dd");

    [Fact]
    public async Task Adding_a_case_makes_it_Active_by_hand_with_the_next_id_and_the_same_case_again_is_merged()
    {
        const string repo = "TccAdd";

        await WriteFeatureNoteAsync();

        var first = await PostAsync<ChangedTestCase>("add", Add(repo, "Open the list"));
        var second = await PostAsync<ChangedTestCase>("add", Add(repo, "Filter the list"));
        var same = await PostAsync<ChangedTestCase>("add", Add(repo, "open THE list"));
        var note = await NoteAsync(repo);

        Assert.Equal(new ChangedTestCase($"test-cases/{repo}/lists.md", "CASE-001", "added"), first);
        Assert.Equal("CASE-002", second.Id);
        Assert.Equal(new ChangedTestCase($"test-cases/{repo}/lists.md", "CASE-001", "merged"), same);
        Assert.Contains($"### CASE-001 Open the list\n> **Active** · hand · Created: {Today}\n", note);
        Assert.DoesNotContain("powerloom-case:", note);
        Assert.Equal(2, System.Text.RegularExpressions.Regex.Matches(note, "### CASE-").Count);

        Cleanup(repo);
    }

    [Fact]
    public async Task A_case_added_as_a_draft_is_saved_Draft_by_hand()
    {
        const string repo = "TccDraft";

        await WriteFeatureNoteAsync();

        var added = await PostAsync<ChangedTestCase>("add", Add(repo, "Open the list") with { Draft = true });
        var note = await NoteAsync(repo);

        Assert.Equal("added", added.Change);
        Assert.Contains($"### CASE-001 Open the list\n> **Draft** · hand · Created: {Today}\n", note);

        Cleanup(repo);
    }

    [Fact]
    public async Task A_case_an_agent_adds_is_always_a_Draft_and_the_same_case_again_does_not_activate_it()
    {
        const string repo = "TccAgent";

        await WriteFeatureNoteAsync();

        var added = await PostAsync<ChangedTestCase>("add", Add(repo, "Open the list") with { Origin = "agent" });
        var same = await PostAsync<ChangedTestCase>("add", Add(repo, "open THE list") with { Origin = "agent" });
        var note = await NoteAsync(repo);

        Assert.Equal("added", added.Change);
        Assert.Equal(new ChangedTestCase($"test-cases/{repo}/lists.md", "CASE-001", "merged-draft"), same);
        Assert.Contains($"### CASE-001 Open the list\n> **Draft** · agent · Created: {Today}\n", note);
        Assert.DoesNotContain("**Active**", note);

        Cleanup(repo);
    }

    [Fact]
    public async Task Updating_a_case_rewrites_only_the_parts_sent_keeps_a_person_s_line_and_notes_the_change_once()
    {
        const string repo = "TccUpdate";

        await WriteFeatureNoteAsync();
        await PostAsync<ChangedTestCase>("add", Add(repo, "Open the list"));
        await File.WriteAllTextAsync(NotePath(repo), (await NoteAsync(repo)).Replace("- Last result: none", "A person's remark.\n- Last result: none"));

        var updated = await PostAsync<ChangedTestCase>("update", new UpdateTestCaseRequest(repo, "CASE-001", "Open the full list", null, null, ["Open the page", "Scroll", "Click Open"], null, "the full list opens", null, "the list got a scroll"));
        var again = await PostAsync<ChangedTestCase>("update", new UpdateTestCaseRequest(repo, "CASE-001", null, null, "[[feature]] § Lists v2", null, null, null, null, "the note moved"));
        var unchanged = await PostAsync<ChangedTestCase>("update", new UpdateTestCaseRequest(repo, "CASE-001", "Open the full list", null, null, null, null, null, null, "nothing new"));
        var note = await NoteAsync(repo);

        Assert.Equal("updated", updated.Change);
        Assert.Equal("updated", again.Change);
        Assert.Equal("unchanged", unchanged.Change);
        Assert.Contains($"### CASE-001 Open the full list\n> **Active** · hand · Created: {Today} · Updated: {Today} (the note moved)\n", note);
        Assert.Contains("- Criterion: Open the list works\n- Source: [[feature]] § Lists v2\n- Data: none\n- Steps:\n  1. Open the page\n  2. Scroll\n  3. Click Open\n- Expected: the full list opens\nA person's remark.\n- Last result: none", note);

        Cleanup(repo);
    }

    [Fact]
    public async Task Approving_a_draft_makes_it_Active()
    {
        const string repo = "TccApprove";

        await WriteFeatureNoteAsync();
        await PostAsync<ChangedTestCase>("add", Add(repo, "Open the list"));
        await File.WriteAllTextAsync(NotePath(repo), (await NoteAsync(repo)).Replace("> **Active** · hand", "> **Draft** · agent"));

        var approved = await PostAsync<ChangedTestCase>("update", new UpdateTestCaseRequest(repo, "CASE-001", null, null, null, null, null, null, true, "approved on the Test cases tab"));

        Assert.Equal("updated", approved.Change);
        Assert.Contains($"> **Active** · agent · Created: {Today} · Updated: {Today} (approved on the Test cases tab)", await NoteAsync(repo));

        Cleanup(repo);
    }

    [Fact]
    public async Task An_agent_s_text_change_of_an_Active_case_makes_it_a_Draft_again_and_needs_the_version_it_read()
    {
        const string repo = "TccAgentEdit";

        await WriteFeatureNoteAsync();
        await PostAsync<ChangedTestCase>("add", Add(repo, "Open the list"));

        var read = await VersionAsync(repo);

        await RefusedAsync("update", AgentEdit(repo, null), 400);
        await RefusedAsync("update", AgentEdit(repo, read) with { Activate = true }, 400);

        var updated = await PostAsync<ChangedTestCase>("update", AgentEdit(repo, read));
        var note = await NoteAsync(repo);

        Assert.Equal("updated", updated.Change);
        Assert.Contains($"> **Draft** · hand · Created: {Today} · Updated: {Today} (the page moved)", note);
        Assert.Contains("- Expected: the list shows its new header", note);

        Cleanup(repo);
    }

    [Fact]
    public async Task A_change_based_on_an_older_version_is_refused_and_the_person_s_text_stays()
    {
        const string repo = "TccStale";

        await WriteFeatureNoteAsync();
        await PostAsync<ChangedTestCase>("add", Add(repo, "Open the list"));

        var read = await VersionAsync(repo);

        await PostAsync<ChangedTestCase>("update", new UpdateTestCaseRequest(repo, "CASE-001", null, null, null, null, null, "a person's expected result", null, "a person's fix"));

        var refusal = await RefusedAsync("update", AgentEdit(repo, read), 409);
        var note = await NoteAsync(repo);

        Assert.Contains("CASE-001 changed since it was read", refusal);
        Assert.Contains("- Expected: a person's expected result", note);
        Assert.DoesNotContain("the list shows its new header", note);

        Cleanup(repo);
    }

    [Fact]
    public async Task An_agent_retires_only_a_Draft_an_agent_wrote()
    {
        const string repo = "TccAgentRetire";

        await WriteFeatureNoteAsync();
        await PostAsync<ChangedTestCase>("add", Add(repo, "Open the list"));
        await PostAsync<ChangedTestCase>("add", Add(repo, "Filter the list") with { Origin = "agent" });

        var refusal = await RefusedAsync("retire", new RetireTestCaseRequest(repo, "CASE-001", "a duplicate", null, ByAgent: true), 400);
        var retired = await PostAsync<ChangedTestCase>("retire", new RetireTestCaseRequest(repo, "CASE-002", "a duplicate", null, ByAgent: true));
        var note = await NoteAsync(repo);

        Assert.Contains("CASE-001 is Active, origin hand: an agent retires only a Draft an agent wrote; ask a person to retire it.", refusal);
        Assert.Equal("retired", retired.Change);
        Assert.Contains($"### CASE-001 Open the list\n> **Active** · hand · Created: {Today}\n", note);

        Cleanup(repo);
    }

    [Fact]
    public async Task A_person_s_add_that_matches_an_agent_s_Draft_merges_into_it_and_leaves_it_Draft()
    {
        const string repo = "TccMergeDraft";

        await WriteFeatureNoteAsync();
        await PostAsync<ChangedTestCase>("add", Add(repo, "Open the list") with { Origin = "agent" });

        var same = await PostAsync<ChangedTestCase>("add", Add(repo, "open THE list"));

        Assert.Equal(new ChangedTestCase($"test-cases/{repo}/lists.md", "CASE-001", "merged-draft"), same);
        Assert.Contains($"### CASE-001 Open the list\n> **Draft** · agent · Created: {Today}\n", await NoteAsync(repo));

        Cleanup(repo);
    }

    [Fact]
    public async Task Retiring_a_case_says_what_replaced_it_or_that_it_was_retired_and_a_retired_case_takes_no_change()
    {
        const string repo = "TccRetire";

        await WriteFeatureNoteAsync();
        await PostAsync<ChangedTestCase>("add", Add(repo, "Open the list"));
        await PostAsync<ChangedTestCase>("add", Add(repo, "Filter the list"));
        await PostAsync<ChangedTestCase>("add", Add(repo, "Sort the list"));

        var replaced = await PostAsync<ChangedTestCase>("retire", new RetireTestCaseRequest(repo, "CASE-001", "covered by the sort case", "CASE-003"));
        var retired = await PostAsync<ChangedTestCase>("retire", new RetireTestCaseRequest(repo, "CASE-002", "the filter is gone", null));
        var note = await NoteAsync(repo);

        Assert.Equal("retired", replaced.Change);
        Assert.Equal("retired", retired.Change);
        Assert.Contains($"### CASE-001 Open the list\n> **Retired** · hand · Created: {Today} · replaced by CASE-003 ({Today})\n- Retired: covered by the sort case\n", note);
        Assert.Contains($"### CASE-002 Filter the list\n> **Retired** · hand · Created: {Today} · retired ({Today})\n- Retired: the filter is gone\n", note);

        Assert.Contains("already retired", await RefusedAsync("retire", new RetireTestCaseRequest(repo, "CASE-001", "again", null), 409));
        Assert.Contains("already retired", await RefusedAsync("update", new UpdateTestCaseRequest(repo, "CASE-002", "New title", null, null, null, null, null, null, "why"), 409));
        Assert.Contains("has no case CASE-009", await RefusedAsync("retire", new RetireTestCaseRequest(repo, "CASE-003", "gone", "CASE-009"), 404));
        Assert.Equal(note, await NoteAsync(repo));

        Cleanup(repo);
    }

    [Fact]
    public async Task A_change_that_is_not_valid_names_a_missing_case_or_another_vault_is_refused()
    {
        const string repo = "TccBad";

        await WriteFeatureNoteAsync();

        await RefusedAsync("add", Add(repo, "New feature case") with { Feature = "new-one", FeatureNotes = null }, 400);
        await RefusedAsync("add", Add(repo, "No steps") with { Steps = [] }, 400);
        await RefusedAsync("add", Add(repo, "From ado") with { Origin = "ado" }, 400);
        await RefusedAsync("update", new UpdateTestCaseRequest(repo, "CASE-001", "Title", null, null, null, null, null, null, " "), 400);
        await RefusedAsync("update", new UpdateTestCaseRequest(repo, "RV-001", "Title", null, null, null, null, null, null, "why"), 400);
        await RefusedAsync("update", new UpdateTestCaseRequest(repo, "CASE-001", null, null, null, null, null, null, null, "why"), 400);
        await RefusedAsync("update", new UpdateTestCaseRequest(repo, "CASE-001", "Title", null, null, null, null, null, null, "why"), 404);
        await RefusedAsync("retire", new RetireTestCaseRequest(repo, "CASE-001", "", null), 400);
        await RefusedAsync("retire", new RetireTestCaseRequest(repo, "CASE-001", "why", "CASE-001"), 400);
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(Add(repo, "A case")).ToUrl("/api/vaults/no-such-vault/test-cases/add");
            scenario.StatusCodeShouldBe(404);
        });

        Assert.False(File.Exists(NotePath(repo)));
    }

    private async Task WriteFeatureNoteAsync()
    {
        Directory.CreateDirectory(Path.Combine(host.VaultRoot, "tc-changes"));
        await File.WriteAllTextAsync(Path.Combine(host.VaultRoot, FeatureNote), "# Lists\n");
    }

    private async Task<T> PostAsync<T>(string action, object request)
    {
        var result = await host.Host.PostJson(request, $"/api/vaults/{PowerLoomHost.Vault}/test-cases/{action}").Receive<T>();

        return result!;
    }

    private async Task<string> RefusedAsync(string action, object request, int status)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl($"/api/vaults/{PowerLoomHost.Vault}/test-cases/{action}");
            scenario.StatusCodeShouldBe(status);
        });

        return await result.ReadAsTextAsync();
    }

    private string NotePath(string repo) => Path.Combine(host.VaultRoot, "test-cases", repo, "lists.md");

    private async Task<string> NoteAsync(string repo) => (await File.ReadAllTextAsync(NotePath(repo))).Replace("\r\n", "\n");

    private void Cleanup(string repo) => Directory.Delete(Path.Combine(host.VaultRoot, "test-cases", repo), recursive: true);

    private async Task<string> VersionAsync(string repo) => TestCaseVersion.Of(TestCaseParser.Parse(await NoteAsync(repo)).Single().Text);

    private static UpdateTestCaseRequest AgentEdit(string repo, string? basedOn)
    {
        return new UpdateTestCaseRequest(repo, "CASE-001", null, null, null, null, null, "the list shows its new header", null, "the page moved", basedOn, ByAgent: true);
    }

    private static AddTestCaseRequest Add(string repo, string title)
    {
        return new AddTestCaseRequest(repo, "lists", [FeatureNote], title, "Open the list works", "[[feature]] § Lists", ["Open the page", $"Click {title}"], null, $"{title} is shown");
    }
}
