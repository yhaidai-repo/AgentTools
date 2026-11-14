using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Docs.CodeRules;
using PowerLoom.Features.Docs.CodeRules.Models;

namespace PowerLoom.Api.Tests.Docs;

// The vault's code rules notes (user decisions 2026-11-14), written only through PowerLoom's API: appended under the note's lock, ids never
// reused, the same rule learned again a source of the first, a retried publication adding nothing, line endings kept; and the earlier
// review rules notes moved once at start.
[Collection(PowerLoomCollection.Name)]
public sealed class CodeRulesTests(PowerLoomHost host)
{
    private const string Route = $"/api/vaults/{PowerLoomHost.Vault}/code-rules/append";

    [Fact]
    public async Task A_new_repo_note_gets_its_header_the_rule_under_its_category_with_the_example_and_the_next_id_for_each_one_after()
    {
        const string repo = "CrNewNote";

        var first = await AppendAsync(repo, Draft("Filter in the query", "Repositories", "Data access", example: new CodeRuleExampleRequest("csharp", "db.Orders.Where(o => o.Open)", "db.Orders.ToList().Where(o => o.Open)")));
        var second = await AppendAsync(repo, Draft("Never log a token", "all", "Security", categoryReason: "none of the starter categories is about secrets"), Draft("Page every list", "Api", "Data access"));
        var note = await NoteAsync(repo);

        Assert.Equal($"code-rules/{repo}.md", first.Path);
        Assert.Equal(["RV-001"], first.Ids);
        Assert.Equal(["RV-002", "RV-003"], second.Ids);
        Assert.StartsWith($"---\ntitle: Code rules – {repo}\n", note.Replace("\r\n", "\n"));
        Assert.Matches($"(?s)## Data access.*### RV-001 Filter in the query.*### RV-003 Page every list.*## Security\n\nNew category: none of the starter categories is about secrets\n\n### RV-002 Never log a token", note.Replace("\r\n", "\n"));
        Assert.Contains("**Example**\n\nDo:\n\n```csharp\ndb.Orders.Where(o => o.Open)\n```\n\nDon't:\n\n```csharp\ndb.Orders.ToList().Where(o => o.Open)\n```", note.Replace("\r\n", "\n"));

        Cleanup(repo);
    }

    [Fact]
    public async Task A_global_rule_goes_to_the_global_note_with_a_GR_id_of_its_own()
    {
        var global = await AppendAsync(null, scope: "global", drafts: Draft("Name things well", "all", "Naming"));
        var again = await AppendAsync(null, scope: "global", drafts: Draft("Keep it small", "all", "Naming"));

        Assert.Equal("code-rules/global.md", global.Path);
        Assert.StartsWith("GR-", global.Ids[0]);
        Assert.StartsWith("GR-", again.Ids[0]);
        Assert.NotEqual(global.Ids[0], again.Ids[0]);
        Assert.Contains("title: Code rules – every repo", await File.ReadAllTextAsync(Path.Combine(host.VaultRoot, "code-rules", "global.md")));

        File.Delete(Path.Combine(host.VaultRoot, "code-rules", "global.md"));
    }

    [Fact]
    public async Task The_same_rule_learned_again_adds_its_source_once_a_retired_one_is_never_merged_into_and_a_retry_adds_nothing()
    {
        const string repo = "CrSame";

        var first = await AppendAsync(repo, Draft("Flag value tuples", "C# code", "Naming", source: "PR 1, ADO thread 1 by Dana (RUN-1)", identity: "id-1"));
        var again = await AppendAsync(repo, Draft("FLAG value tuples.", "c# code", "Naming", source: "PR 2, ADO thread 2 by Lee (RUN-2)", identity: "id-2"));
        var retry = await AppendAsync(repo, Draft("FLAG value tuples.", "c# code", "Naming", source: "PR 2, ADO thread 2 by Lee (RUN-2)", identity: "id-2"));
        var sameThread = await AppendAsync(repo, Draft("Flag value tuples", "C# code", "Naming", source: "PR 2, ADO thread 2 by Lee (RUN-9)", identity: "id-3"));
        var note = (await NoteAsync(repo)).Replace("\r\n", "\n");

        Assert.All(new[] { first, again, retry, sameThread }, result => Assert.Equal(["RV-001"], result.Ids));
        Assert.Contains("- Source: PR 1, ADO thread 1 by Dana (RUN-1); PR 2, ADO thread 2 by Lee (RUN-2)\n", note);
        Assert.Single(System.Text.RegularExpressions.Regex.Matches(note, "### RV-"));

        await File.WriteAllTextAsync(Path.Combine(host.VaultRoot, "code-rules", $"{repo}.md"), note.Replace("> **Active**", "> **Retired**"));

        var next = await AppendAsync(repo, Draft("Flag value tuples", "C# code", "Naming", source: "PR 3, ADO thread 3 by Kim (RUN-3)"));

        Assert.Equal(["RV-002"], next.Ids);

        Cleanup(repo);
    }

    [Fact]
    public async Task Appends_at_the_same_time_get_distinct_ids_and_lose_none()
    {
        const string repo = "CrConcurrent";

        var results = await Task.WhenAll(Enumerable.Range(1, 8).Select(number => AppendAsync(repo, Draft($"Rule number {number} of the batch", "all", number % 2 == 0 ? "Naming" : "Security", categoryReason: "none fits"))));
        var ids = results.SelectMany(result => result.Ids).ToList();
        var note = await NoteAsync(repo);

        Assert.Equal(8, ids.Distinct().Count());
        Assert.Equal(Enumerable.Range(1, 8).Select(number => $"RV-{number:000}"), ids.Order());
        Assert.Equal(8, System.Text.RegularExpressions.Regex.Matches(note, "### RV-").Count);

        Cleanup(repo);
    }

    [Fact]
    public async Task A_note_with_windows_line_endings_stays_that_way_and_a_persons_edit_is_kept()
    {
        const string repo = "CrCrlf";

        await AppendAsync(repo, Draft("First rule", "all", "Naming"));
        await File.WriteAllTextAsync(Path.Combine(host.VaultRoot, "code-rules", $"{repo}.md"), (await NoteAsync(repo)).Replace("\r\n", "\n").Replace("\n", "\r\n") + "\r\nA person's own paragraph.\r\n");

        await AppendAsync(repo, Draft("Second rule", "all", "Naming"), Draft("Third rule", "all", "Security", categoryReason: "none fits"));

        var note = await NoteAsync(repo);

        Assert.DoesNotMatch("(?<!\r)\n", note);
        Assert.Contains("A person's own paragraph.", note);
        Assert.Contains("### RV-003 Third rule", note);

        Cleanup(repo);
    }

    [Fact]
    public async Task A_request_that_is_not_valid_or_for_another_vault_is_refused_and_writes_nothing()
    {
        await RefusedAsync(PowerLoomHost.Vault, new AppendCodeRulesRequest("nowhere", "CrBad", [Draft("A rule", "all", "Naming")]), 400);
        await RefusedAsync(PowerLoomHost.Vault, new AppendCodeRulesRequest("repo", " ", [Draft("A rule", "all", "Naming")]), 400);
        await RefusedAsync(PowerLoomHost.Vault, new AppendCodeRulesRequest("repo", "CrBad", []), 400);
        await RefusedAsync(PowerLoomHost.Vault, new AppendCodeRulesRequest("repo", "CrBad", [Draft("A rule", "all", "")]), 400);
        await RefusedAsync(PowerLoomHost.Vault, new AppendCodeRulesRequest("repo", "CrBad", [Draft("A rule", "all", "Naming") with { Kind = "idea" }]), 400);
        await RefusedAsync("no-such-vault", new AppendCodeRulesRequest("repo", "CrBad", [Draft("A rule", "all", "Naming")]), 404);

        Assert.False(File.Exists(Path.Combine(host.VaultRoot, "code-rules", "CrBad.md")));
    }

    [Fact]
    public async Task A_repo_named_global_keeps_its_rules_apart_from_the_global_note()
    {
        var result = await AppendAsync("global", Draft("Only for the repo called global", "all", "Naming"));

        Assert.Equal("code-rules/repo-global.md", result.Path);

        File.Delete(Path.Combine(host.VaultRoot, "code-rules", "repo-global.md"));
    }

    [Fact]
    public async Task Review_rules_notes_move_to_code_rules_once_with_their_ids_and_one_with_a_target_is_left_and_reported()
    {
        var folder = Path.Combine(host.VaultRoot, "review-rules");
        var rules = Path.Combine(host.VaultRoot, "code-rules");
        const string old = "---\ntitle: Review rules – Moved\ntags: [review-rules, code-review]\n---\n# Review rules – Moved\n\n## RV-001 Return errors without status codes\n> **Active** · lesson · Created: 2026-10-29\n- Applies to: Services\n\n## [RESOLVED] RV-002 Old rule\n> **Active** · decision · Created: 2026-10-30\n- Applies to: all\n";

        Directory.CreateDirectory(folder);
        Directory.CreateDirectory(rules);
        await File.WriteAllTextAsync(Path.Combine(folder, "CrMoved.md"), old.Replace("\n", "\r\n"));
        await File.WriteAllTextAsync(Path.Combine(folder, "CrKept.md"), old);
        await File.WriteAllTextAsync(Path.Combine(rules, "CrKept.md"), "# Mine\n");

        using var scope = host.Host.Services.CreateScope();
        var migration = scope.ServiceProvider.GetRequiredService<ReviewRulesMigration>();
        var first = await migration.MigrateAsync(PowerLoomHost.Vault, CancellationToken.None);
        var second = await migration.MigrateAsync(PowerLoomHost.Vault, CancellationToken.None);
        var moved = await File.ReadAllTextAsync(Path.Combine(rules, "CrMoved.md"));

        Assert.Empty(Directory.GetFiles(rules, "*.tmp"));
        Assert.Equal(["CrMoved.md"], first.Moved);
        Assert.Equal(["CrKept.md"], first.Left);
        Assert.Empty(second.Moved);
        Assert.Equal(["CrKept.md"], second.Left);
        Assert.Equal("# Mine\n", await File.ReadAllTextAsync(Path.Combine(rules, "CrKept.md")));
        Assert.False(File.Exists(Path.Combine(folder, "CrMoved.md")));
        Assert.True(File.Exists(Path.Combine(folder, "CrKept.md")));
        Assert.Contains("## General\r\n\r\n### RV-001 Return errors without status codes", moved);
        Assert.Contains("### [RESOLVED] RV-002 Old rule", moved);
        Assert.Contains("title: Code rules – Moved", moved);
        Assert.Contains("tags: [code-rules, code-review]", moved);

        File.Delete(Path.Combine(folder, "CrKept.md"));
        File.Delete(Path.Combine(rules, "CrKept.md"));
        File.Delete(Path.Combine(rules, "CrMoved.md"));
    }

    private async Task<AppendedCodeRules> AppendAsync(string? repo, params CodeRuleDraftRequest[] drafts) => await AppendAsync(repo, "repo", drafts);

    private async Task<AppendedCodeRules> AppendAsync(string? repo, string scope, params CodeRuleDraftRequest[] drafts)
    {
        var result = await host.Host.PostJson(new AppendCodeRulesRequest(scope, repo, drafts), Route).Receive<AppendedCodeRules>();

        return result!;
    }

    private async Task RefusedAsync(string vault, AppendCodeRulesRequest request, int status)
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl($"/api/vaults/{vault}/code-rules/append");
            scenario.StatusCodeShouldBe(status);
        });
    }

    private Task<string> NoteAsync(string repo) => File.ReadAllTextAsync(Path.Combine(host.VaultRoot, "code-rules", $"{repo}.md"));

    private void Cleanup(string repo) => File.Delete(Path.Combine(host.VaultRoot, "code-rules", $"{repo}.md"));

    private static CodeRuleDraftRequest Draft(string rule, string appliesTo, string category, string? categoryReason = null, CodeRuleExampleRequest? example = null, string source = "PR 1, ADO thread 1 by Dana (RUN-1)", string? identity = null)
    {
        return new CodeRuleDraftRequest("lesson", rule, appliesTo, "why", category, categoryReason, example, source, "what they said", identity);
    }
}
