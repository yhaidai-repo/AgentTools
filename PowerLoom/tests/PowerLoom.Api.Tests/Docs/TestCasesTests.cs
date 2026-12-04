using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Docs.TestCases;
using PowerLoom.Features.Docs.TestCases.Models;
using PowerLoom.Features.Repos.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.Docs;

// A run's save to the vault's test cases (design 2026-12-03): `test-cases/<folder>/<feature>.md` written only by PowerLoom's API under the
// repo's id lock, ids numbered per repo across its features, a retried save adding nothing, the same case merged, a person's edit kept
// against a run that read an older text, line endings kept, and the folder named by the repo's test-case folder key.
[Collection(PowerLoomCollection.Name)]
public sealed class TestCasesTests(PowerLoomHost host)
{
    private const string Route = $"/api/vaults/{PowerLoomHost.Vault}/test-cases/save";
    private const string FeatureNote = "tc-notes/alpha-feature.md";
    private const string OtherFeatureNote = "tc-notes/beta-feature.md";

    private static readonly string Today = DateOnly.FromDateTime(DateTime.UtcNow).ToString("yyyy-MM-dd");

    [Fact]
    public async Task A_new_feature_note_gets_its_header_and_ids_run_on_across_the_repo_s_features()
    {
        const string repo = "TcHeader";

        await WriteFeatureNotesAsync();

        var saved = await SaveAsync(repo, [Draft("alpha", "Open the list", ran: true), Draft("alpha", "Filter the list"), Draft("beta", "Export the list", notes: [OtherFeatureNote])]);
        var alpha = await NoteAsync(repo, "alpha");
        var beta = await NoteAsync(repo, "beta");

        Assert.Equal(["CASE-001", "CASE-002", "CASE-003"], saved.Ids);
        Assert.Empty(saved.Refused);
        Assert.StartsWith($"---\ntitle: Test cases – {repo} · alpha\ntype: register\naudience: [dev, agent]\nstatus: current\nrepo: {repo}\nfeature: alpha\nfeature_notes: [\"{FeatureNote}\"]\nlast_verified: {Today}\ntags: [test-cases, alpha]\n---\n# Test cases – {repo} · alpha\n", alpha);
        Assert.Contains($"**One case, one place:** a case lives in one feature of one repo; cite it as {repo}/CASE-nnn, never copy it.", alpha);
        Assert.Contains($"### CASE-001 Open the list\n> **Active** · agent · Created: {Today}\n- Criterion: Open the list works\n- Source: [[alpha-feature]] § Lists\n- Data: demo vault\n- Steps:\n  1. Open the page\n  2. Click Open the list\n- Expected: Open the list is shown\n- Last result: none\n<!-- powerloom-case:", alpha);
        Assert.Contains("### CASE-002 Filter the list\n> **Draft** · agent", alpha);
        Assert.Contains("### CASE-003 Export the list", beta);

        Cleanup(repo);
    }

    [Fact]
    public async Task The_same_save_twice_writes_nothing_the_second_time_and_a_retry_keeps_its_ids()
    {
        const string repo = "TcRetry";

        await WriteFeatureNotesAsync();

        var request = new SaveTestCasesRequest(repo, [Draft("alpha", "Open the list", ran: true), Draft("alpha", "Filter the list")], [Result(null, IdentityOf("Open the list"), "pass")]);
        var first = await SaveAsync(request);
        var bytes = await File.ReadAllBytesAsync(NotePath(repo, "alpha"));
        var written = File.GetLastWriteTimeUtc(NotePath(repo, "alpha"));
        var second = await SaveAsync(request);

        Assert.Equal(first.Ids, second.Ids);
        Assert.Empty(second.RefusedResults);
        Assert.Equal(bytes, await File.ReadAllBytesAsync(NotePath(repo, "alpha")));
        Assert.Equal(written, File.GetLastWriteTimeUtc(NotePath(repo, "alpha")));
        Assert.Contains("- Last result: pass · 2026-12-03 · build 2026.12.3 · RUN-42", await NoteAsync(repo, "alpha"));

        Cleanup(repo);
    }

    [Fact]
    public async Task A_case_equal_to_an_active_one_of_the_feature_takes_its_id_and_a_retired_one_is_never_merged_into()
    {
        const string repo = "TcMerge";

        await WriteFeatureNotesAsync();

        var first = await SaveAsync(repo, [Draft("alpha", "Open the list")]);
        var same = await SaveAsync(repo, [Draft("alpha", "OPEN the list.", identity: "aaaaaaaaaaaa", ran: true) with { Criterion = "open the LIST works" }]);
        var note = await NoteAsync(repo, "alpha");

        Assert.Equal(["CASE-001"], first.Ids);
        Assert.Equal(["CASE-001"], same.Ids);
        Assert.Single(System.Text.RegularExpressions.Regex.Matches(note, "### CASE-"));
        Assert.Contains("> **Active** · agent", note);

        await File.WriteAllTextAsync(NotePath(repo, "alpha"), note.Replace("> **Active**", "> **Retired**"));

        var next = await SaveAsync(repo, [Draft("alpha", "Open the list", identity: "bbbbbbbbbbbb")]);

        Assert.Equal(["CASE-002"], next.Ids);

        Cleanup(repo);
    }

    [Fact]
    public async Task A_run_s_change_of_a_case_a_person_edited_since_is_refused_and_the_person_s_text_stays()
    {
        const string repo = "TcBasedOn";

        await WriteFeatureNotesAsync();
        await SaveAsync(repo, [Draft("alpha", "Open the list", ran: true)]);

        var read = TestCaseVersion.Of(TestCaseParser.Parse(await NoteAsync(repo, "alpha")).Single().Text);
        var edited = (await NoteAsync(repo, "alpha")).Replace("- Expected: Open the list is shown", "- Expected: the person's own expectation");

        await File.WriteAllTextAsync(NotePath(repo, "alpha"), edited);

        var change = Draft("alpha", "Open the list") with { Id = "CASE-001", Expected = "the run's new expectation", BasedOn = read, ChangeReason = "the page changed" };
        var refused = await SaveAsync(repo, [change]);
        var current = TestCaseVersion.Of(TestCaseParser.Parse(await NoteAsync(repo, "alpha")).Single().Text);
        var accepted = await SaveAsync(repo, [change with { BasedOn = current }]);
        var note = await NoteAsync(repo, "alpha");

        Assert.Equal([null], refused.Ids);
        Assert.Contains("CASE-001 changed since the run read it", Assert.Single(refused.Refused).Reason);
        Assert.Equal(["CASE-001"], accepted.Ids);
        Assert.Contains("- Expected: the run's new expectation", note);
        Assert.Contains($"> **Active** · agent · Created: {Today} · Updated: {Today} (the page changed)", note);
        Assert.NotEqual(current, TestCaseVersion.Of(TestCaseParser.Parse(note).Single().Text));

        Cleanup(repo);
    }

    [Fact]
    public async Task A_new_result_does_not_change_a_case_s_version_and_a_retired_case_takes_results_but_no_text_change()
    {
        const string repo = "TcResults";

        await WriteFeatureNotesAsync();
        await SaveAsync(repo, [Draft("alpha", "Open the list", ran: true)]);

        var before = TestCaseVersion.Of(TestCaseParser.Parse(await NoteAsync(repo, "alpha")).Single().Text);
        var results = await SaveAsync(new SaveTestCasesRequest(repo, null, [Result("CASE-001", null, "fail", "PBI 41"), Result("CASE-099", null, "pass")]));

        Assert.Equal(before, TestCaseVersion.Of(TestCaseParser.Parse(await NoteAsync(repo, "alpha")).Single().Text));
        Assert.Contains("- Last result: fail · 2026-12-03 · build 2026.12.3 · RUN-42 · bug PBI 41", await NoteAsync(repo, "alpha"));
        Assert.Equal(1, Assert.Single(results.RefusedResults).Index);

        await File.WriteAllTextAsync(NotePath(repo, "alpha"), (await NoteAsync(repo, "alpha")).Replace("> **Active**", "> **Retired**"));

        var retired = await SaveAsync(new SaveTestCasesRequest(repo, [Draft("alpha", "Open the list") with { Id = "CASE-001", Expected = "changed", BasedOn = before, ChangeReason = "why" }], [Result("CASE-001", null, "pass")]));
        var note = await NoteAsync(repo, "alpha");

        Assert.Contains("is retired", Assert.Single(retired.Refused).Reason);
        Assert.Empty(retired.RefusedResults);
        Assert.Contains("- Last result: pass · 2026-12-03", note);
        Assert.DoesNotContain("- Expected: changed", note);

        Cleanup(repo);
    }

    [Fact]
    public async Task A_note_with_windows_line_endings_keeps_them_and_a_person_s_paragraph()
    {
        const string repo = "TcCrlf";

        await WriteFeatureNotesAsync();
        await SaveAsync(repo, [Draft("alpha", "Open the list")]);
        await File.WriteAllTextAsync(NotePath(repo, "alpha"), (await NoteAsync(repo, "alpha")).Replace("\n", "\r\n") + "\r\nA person's own paragraph.\r\n");

        await SaveAsync(new SaveTestCasesRequest(repo, [Draft("alpha", "Filter the list")], [Result("CASE-001", null, "pass")]));

        var note = await File.ReadAllTextAsync(NotePath(repo, "alpha"));

        Assert.DoesNotMatch("(?<!\r)\n", note);
        Assert.Contains("A person's own paragraph.", note);
        Assert.Contains("### CASE-002 Filter the list", note);
        Assert.Contains("- Last result: pass", note);

        Cleanup(repo);
    }

    [Fact]
    public async Task A_run_may_start_a_feature_without_feature_notes_and_its_header_lists_none()
    {
        const string repo = "TcNewFeature";

        await WriteFeatureNotesAsync();

        var saved = await SaveAsync(repo, [Draft("alpha", "Open the list"), Draft("gamma", "No notes", notes: []), Draft("epsilon", "Adopted case", notes: []) with { Origin = "ado" }]);
        var gamma = await NoteAsync(repo, "gamma");

        Assert.Equal(["CASE-001", "CASE-002", "CASE-003"], saved.Ids);
        Assert.Empty(saved.Refused);
        Assert.Contains("\nfeature: gamma\nfeature_notes: []\n", gamma);
        Assert.Contains("### CASE-002 No notes", gamma);

        Cleanup(repo);
    }

    [Fact]
    public async Task A_new_feature_whose_named_feature_notes_are_not_in_the_vault_is_refused_for_that_case_only()
    {
        const string repo = "TcMissingNotes";

        await WriteFeatureNotesAsync();

        var saved = await SaveAsync(repo, [Draft("alpha", "Open the list"), Draft("delta", "Missing notes", notes: ["tc-notes/nowhere.md"]), Draft("Bad Feature", "Bad slug")]);

        Assert.Equal(["CASE-001", null, null], saved.Ids);
        Assert.Equal([1, 2], saved.Refused.Select(refused => refused.Index));
        Assert.Contains("tc-notes/nowhere.md", saved.Refused[0].Reason);
        Assert.False(File.Exists(NotePath(repo, "delta")));

        Cleanup(repo);
    }

    [Fact]
    public async Task A_request_that_is_not_valid_or_for_another_vault_is_refused_and_writes_nothing()
    {
        await RefusedAsync(PowerLoomHost.Vault, new SaveTestCasesRequest("TcBad", [], []), 400);
        await RefusedAsync(PowerLoomHost.Vault, new SaveTestCasesRequest(" ", [Draft("alpha", "A case")], null), 400);
        await RefusedAsync(PowerLoomHost.Vault, new SaveTestCasesRequest("TcBad", Enumerable.Range(1, 51).Select(number => Draft("alpha", $"Case {number}")).ToList(), null), 400);
        await RefusedAsync("no-such-vault", new SaveTestCasesRequest("TcBad", [Draft("alpha", "A case")], null), 404);

        Assert.False(Directory.Exists(Path.Combine(host.VaultRoot, "test-cases", "TcBad")));
    }

    [Fact]
    public async Task A_repo_s_test_case_folder_key_names_its_folder_and_without_one_the_repo_s_name_does()
    {
        const string keyed = "TcKeyed-flow";
        const string plain = "TcPlain";

        await WriteFeatureNotesAsync();
        await SeedRepoAsync(keyed);
        await SeedRepoAsync(plain);
        await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new TestCasesFolderRequest("TcKeyed")).ToUrl($"/api/vaults/{PowerLoomHost.Vault}/repos/{RepoId(keyed)}/test-cases-folder");
            scenario.StatusCodeShouldBeOk();
        });

        await SaveAsync(keyed, [Draft("alpha", "Open the list")]);
        await SaveAsync(plain, [Draft("alpha", "Open the list")]);

        var keyedNote = await NoteAsync("TcKeyed", "alpha");

        Assert.Contains("title: Test cases – TcKeyed · alpha", keyedNote);
        Assert.False(Directory.Exists(Path.Combine(host.VaultRoot, "test-cases", keyed)));
        Assert.True(File.Exists(NotePath(plain, "alpha")));

        Cleanup("TcKeyed");
        Cleanup(plain);
    }

    private async Task WriteFeatureNotesAsync()
    {
        Directory.CreateDirectory(Path.Combine(host.VaultRoot, "tc-notes"));
        await File.WriteAllTextAsync(Path.Combine(host.VaultRoot, FeatureNote), "# Alpha\n");
        await File.WriteAllTextAsync(Path.Combine(host.VaultRoot, OtherFeatureNote), "# Beta\n");
    }

    private async Task SeedRepoAsync(string name)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        if (await db.Repos.AnyAsync(repo => repo.Id == RepoId(name)))
        {
            return;
        }

        db.Repos.Add(new Repo { Id = RepoId(name), Vault = PowerLoomHost.Vault, Kind = RepoKind.Local, AdoProject = "", Name = name, RemoteUrl = name, SyncedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
    }

    private static string RepoId(string name) => $"local-{name}";

    private Task<SavedTestCases> SaveAsync(string repo, IReadOnlyList<TestCaseDraftRequest> cases) => SaveAsync(new SaveTestCasesRequest(repo, cases, null));

    private async Task<SavedTestCases> SaveAsync(SaveTestCasesRequest request)
    {
        var result = await host.Host.PostJson(request, Route).Receive<SavedTestCases>();

        return result!;
    }

    private async Task RefusedAsync(string vault, SaveTestCasesRequest request, int status)
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl($"/api/vaults/{vault}/test-cases/save");
            scenario.StatusCodeShouldBe(status);
        });
    }

    private string NotePath(string folder, string feature) => Path.Combine(host.VaultRoot, "test-cases", folder, $"{feature}.md");

    private async Task<string> NoteAsync(string folder, string feature) => (await File.ReadAllTextAsync(NotePath(folder, feature))).Replace("\r\n", "\n");

    private void Cleanup(string folder) => Directory.Delete(Path.Combine(host.VaultRoot, "test-cases", folder), recursive: true);

    private static TestCaseDraftRequest Draft(string feature, string title, IReadOnlyList<string>? notes = null, string? identity = null, bool ran = false)
    {
        var steps = new[] { "Open the page", $"Click {title}" };

        return new TestCaseDraftRequest(null, feature, notes ?? [FeatureNote], title, $"{title} works", "[[alpha-feature]] § Lists", steps, "demo vault", $"{title} is shown", "agent", identity ?? IdentityOf(title), null, null, ran);
    }

    private static string IdentityOf(string title) => Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(title)))[..12];

    private static TestCaseResultRequest Result(string? id, string? identity, string verdict, string? bug = null)
    {
        return new TestCaseResultRequest(id, identity, verdict, "2026-12-03", "build 2026.12.3", "RUN-42", bug);
    }
}
