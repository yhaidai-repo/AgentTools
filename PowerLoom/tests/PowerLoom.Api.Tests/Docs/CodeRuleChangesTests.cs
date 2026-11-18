using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Docs.CodeRules;
using PowerLoom.Features.Docs.CodeRules.Models;
using PowerLoom.Features.Vaults.Add;

namespace PowerLoom.Api.Tests.Docs;

// What a chat changes in the vault's code rules notes (user decisions 2026-11-18), all through PowerLoom's API under the note's lock: a rule
// added with the next id, edited with its change on the status line, retired as replaced or resolved, repo rules promoted to one global rule
// with their sources merged; a global rule is never repeated in a repo's note; a note written before the "one rule, one place" header line
// gets it once.
[Collection(PowerLoomCollection.Name)]
public sealed class CodeRuleChangesTests(PowerLoomHost host)
{
    private static readonly string Today = DateOnly.FromDateTime(DateTime.UtcNow).ToString("yyyy-MM-dd");

    [Fact]
    public async Task Adding_a_rule_gives_the_next_id_the_example_and_a_status_line_and_a_new_note_has_the_one_place_line()
    {
        const string repo = "CcAdd";

        var first = await PostAsync<ChangedCodeRule>("add", Add(repo, "Filter in the query", "Repositories", example: new CodeRuleExampleRequest("csharp", "db.Orders.Where(o => o.Open)", "db.Orders.ToList()")));
        var second = await PostAsync<ChangedCodeRule>("add", Add(repo, "Page every list", "Api"));
        var note = (await NoteAsync(repo)).Replace("\r\n", "\n");

        Assert.Equal(new ChangedCodeRule($"code-rules/{repo}.md", "RV-001", "added"), first);
        Assert.Equal("RV-002", second.Id);
        Assert.Contains($"> **Active** · decision · Created: {Today}", note);
        Assert.Contains("- Why: because", note);
        Assert.Contains("- Source: chat with Dana", note);
        Assert.DoesNotContain("- Quote:", note);
        Assert.Contains("Do:\n\n```csharp\ndb.Orders.Where(o => o.Open)\n```", note);
        Assert.Contains("**One rule, one place:** a rule that holds for every repo of this vault belongs in `code-rules/global.md`", note);

        Cleanup(repo);
    }

    [Fact]
    public async Task A_repo_rule_that_repeats_an_active_global_rule_is_refused_naming_it_and_writes_nothing_while_a_retired_one_does_not_block()
    {
        const string repo = "CcRepeat";

        DeleteGlobal();

        var global = await PostAsync<ChangedCodeRule>("add", Add(null, "Never log a token", "all", scope: "global"));
        var refused = await RefusedAsync("add", Add(repo, "NEVER log a token.", "All"), 409);

        Assert.StartsWith("GR-", global.Id);
        Assert.Contains($"{global.Id} already says this for every repo", refused);
        Assert.False(File.Exists(NotePath(repo)));

        await PostAsync<ChangedCodeRule>("retire", new RetireCodeRuleRequest(null, global.Id, "obsolete", null));

        var allowed = await PostAsync<ChangedCodeRule>("add", Add(repo, "Never log a token", "all"));

        Assert.Equal("RV-001", allowed.Id);

        Cleanup(repo);
        DeleteGlobal();
    }

    [Fact]
    public async Task Updating_a_rule_changes_only_what_is_sent_adds_the_updated_part_to_the_status_line_and_keeps_windows_line_endings()
    {
        const string repo = "CcUpdate";

        await PostAsync<ChangedCodeRule>("add", Add(repo, "Filter in the query", "Repositories"));
        await File.WriteAllTextAsync(NotePath(repo), (await NoteAsync(repo)).Replace("\r\n", "\n").Replace("\n", "\r\n") + "\r\nA person's paragraph.\r\n");

        var updated = await PostAsync<ChangedCodeRule>("update", new UpdateCodeRuleRequest(repo, "RV-001", "Filter and page in the query", null, "less memory", new CodeRuleExampleRequest("csharp", "query.Take(10)", null), "wording sharpened"));
        var note = await NoteAsync(repo);

        Assert.Equal("updated", updated.Change);
        Assert.DoesNotMatch("(?<!\r)\n", note);
        Assert.Contains("### RV-001 Filter and page in the query\r\n", note);
        Assert.Contains($"> **Active** · decision · Created: {Today} · Updated: {Today} (wording sharpened)\r\n", note);
        Assert.Contains("- Applies to: Repositories\r\n", note);
        Assert.Contains("- Why: less memory\r\n", note);
        Assert.Contains("query.Take(10)", note);
        Assert.Contains("A person's paragraph.", note);

        await RefusedAsync("update", new UpdateCodeRuleRequest(repo, "RV-009", "x", null, null, null, "why"), 404);
        await RefusedAsync("update", new UpdateCodeRuleRequest(repo, "RV-001", null, null, null, null, "nothing sent"), 400);

        Cleanup(repo);
    }

    [Fact]
    public async Task Retiring_a_rule_sets_the_retired_status_with_replaced_by_or_resolved_and_the_reason_and_its_id_is_never_reused()
    {
        const string repo = "CcRetire";

        await PostAsync<ChangedCodeRule>("add", Add(repo, "First rule", "all"));
        await PostAsync<ChangedCodeRule>("add", Add(repo, "Second rule", "all"));
        await PostAsync<ChangedCodeRule>("retire", new RetireCodeRuleRequest(repo, "RV-001", "now global", "GR-004"));
        await PostAsync<ChangedCodeRule>("retire", new RetireCodeRuleRequest(repo, "RV-002", "no longer true", null));

        var note = (await NoteAsync(repo)).Replace("\r\n", "\n");
        var next = await PostAsync<ChangedCodeRule>("add", Add(repo, "Third rule", "all"));

        Assert.Contains($"> **Retired** · decision · Created: {Today} · replaced by GR-004 ({Today})\n- Retired: now global", note);
        Assert.Contains("### [RESOLVED] RV-002 Second rule", note);
        Assert.Contains($"> **Retired** · decision · Created: {Today} · resolved ({Today})\n- Retired: no longer true", note);
        Assert.Equal("RV-003", next.Id);

        await RefusedAsync("retire", new RetireCodeRuleRequest(repo, "RV-001", "again", null), 409);

        Cleanup(repo);
    }

    [Fact]
    public async Task Promoting_repo_rules_makes_one_global_rule_with_merged_sources_retires_one_copy_and_trims_the_other()
    {
        const string one = "CcPromoteA";
        const string two = "CcPromoteB";

        DeleteGlobal();

        await PostAsync<ChangedCodeRule>("add", Add(one, "Name tests after behaviour", "Tests", source: "PR 1 thread 1"));
        await PostAsync<ChangedCodeRule>("add", Add(two, "Name tests after behaviour in the api tests", "Tests", source: "PR 2 thread 2; PR 1 thread 1"));

        var promoted = await PostAsync<PromotedCodeRules>("promote", new PromoteCodeRulesRequest("Tests", "Name a test after the behaviour it checks", "Tests", "readable failures", "chat with Lee", null, [new PromotedRepoRule(one, "RV-001", null), new PromotedRepoRule(two, "RV-001", "Api tests end with the status they expect")]));
        var global = (await File.ReadAllTextAsync(NotePath("global"))).Replace("\r\n", "\n");
        var first = (await NoteAsync(one)).Replace("\r\n", "\n");
        var second = (await NoteAsync(two)).Replace("\r\n", "\n");

        Assert.Equal(("code-rules/global.md", "GR-001"), (promoted.Path, promoted.Id));
        Assert.Equal([$"{one} RV-001"], promoted.Retired);
        Assert.Equal([$"{two} RV-001"], promoted.Trimmed);
        Assert.Contains("### GR-001 Name a test after the behaviour it checks", global);
        Assert.Contains("- Source: PR 1 thread 1; PR 2 thread 2; chat with Lee\n", global);
        Assert.Contains($"> **Retired** · decision · Created: {Today} · replaced by GR-001 ({Today})", first);
        Assert.Contains("### RV-001 Api tests end with the status they expect", second);
        Assert.Contains($"· Updated: {Today} (the part for every repo moved to GR-001)", second);

        await RefusedAsync("promote", new PromoteCodeRulesRequest("Tests", "Again", "Tests", "why", null, null, [new PromotedRepoRule(one, "RV-001", null), new PromotedRepoRule(two, "RV-001", null)]), 409);

        Assert.Single(System.Text.RegularExpressions.Regex.Matches((await File.ReadAllTextAsync(NotePath("global"))).Replace("\r\n", "\n"), "### GR-"));

        Cleanup(one);
        Cleanup(two);
        DeleteGlobal();
    }

    [Fact]
    public async Task The_header_line_is_added_once_to_an_old_note_before_its_first_section_and_a_second_run_changes_nothing()
    {
        var old = "---\ntitle: Code rules – Old\n---\n# Code rules – Old\n\nIntro.\n\n## Naming\n\n### RV-001 Name things\n> **Active** · lesson · Created: 2026-11-01\n- Applies to: all\n";

        Directory.CreateDirectory(Path.Combine(host.VaultRoot, "code-rules"));
        await File.WriteAllTextAsync(NotePath("CcOld"), old.Replace("\n", "\r\n"));
        await File.WriteAllTextAsync(NotePath("CcOldGlobalLike"), "# No sections\n");

        var migration = host.Host.Services.GetRequiredService<CodeRuleHeaderMigration>();
        var first = await migration.MigrateAsync(PowerLoomHost.Vault, CancellationToken.None);
        var afterFirst = await NoteAsync("CcOld");
        var second = await migration.MigrateAsync(PowerLoomHost.Vault, CancellationToken.None);

        Assert.Contains("CcOld.md", first);
        Assert.Empty(second);
        Assert.Equal(afterFirst, await NoteAsync("CcOld"));
        Assert.DoesNotMatch("(?<!\r)\n", afterFirst);
        Assert.Matches("Intro\\.\r\n\r\n\\*\\*One rule, one place:\\*\\* [^\r\n]+\r\n\\*\\*Check reports:\\*\\* [^\r\n]+\\[\\[_report-template\\]\\][^\r\n]+\r\n\r\n## Naming\r\n\r\n### RV-001", afterFirst);
        Assert.EndsWith("# No sections\n\n" + CodeRuleRender.OneRuleOnePlace("repo") + "\n" + CodeRuleRender.ReportPointer + "\n", await NoteAsync("CcOldGlobalLike"));
        Assert.Single(System.Text.RegularExpressions.Regex.Matches(afterFirst, "One rule, one place"));
        Assert.Single(System.Text.RegularExpressions.Regex.Matches(afterFirst, "Check reports"));

        Cleanup("CcOld");
        Cleanup("CcOldGlobalLike");
    }

    [Fact]
    public async Task A_note_with_the_one_place_line_but_no_pointer_gets_only_the_pointer_and_the_report_template_is_not_treated_as_a_note()
    {
        var oneLine = CodeRuleRender.OneRuleOnePlace("repo");

        Directory.CreateDirectory(Path.Combine(host.VaultRoot, "code-rules"));
        await File.WriteAllTextAsync(NotePath("CcHalf"), $"# Half\n\n{oneLine}\n\n## Naming\n");
        await File.WriteAllTextAsync(NotePath("_report-template"), "# Template\n\n## Layout\n");

        var changed = await host.Host.Services.GetRequiredService<CodeRuleHeaderMigration>().MigrateAsync(PowerLoomHost.Vault, CancellationToken.None);
        var note = await NoteAsync("CcHalf");

        Assert.Contains("CcHalf.md", changed);
        Assert.DoesNotContain("_report-template.md", changed);
        Assert.Equal("# Template\n\n## Layout\n", await NoteAsync("_report-template"));
        Assert.Equal($"# Half\n\n{oneLine}\n\n{CodeRuleRender.ReportPointer}\n\n## Naming\n", note.Replace("\r\n", "\n"));

        Cleanup("CcHalf");
        Cleanup("_report-template");
    }

    [Fact]
    public async Task The_report_template_is_installed_in_the_vault_s_code_rules_folder_refreshed_when_it_differs_and_left_alone_when_it_is_current()
    {
        var initializer = host.Host.Services.GetRequiredService<VaultInitializer>();

        Cleanup("_report-template");

        var installed = await initializer.RefreshOwnedFilesAsync(PowerLoomHost.Vault, CancellationToken.None);
        var content = await NoteAsync("_report-template");

        await File.WriteAllTextAsync(NotePath("_report-template"), "edited by hand");

        var refreshed = await initializer.RefreshOwnedFilesAsync(PowerLoomHost.Vault, CancellationToken.None);
        var current = await initializer.RefreshOwnedFilesAsync(PowerLoomHost.Vault, CancellationToken.None);

        Assert.True(installed);
        Assert.Equal($"# Report template for {PowerLoomHost.Vault}\n", content.Replace("\r\n", "\n"));
        Assert.True(refreshed);
        Assert.Equal(content, await NoteAsync("_report-template"));
        Assert.False(current);

        Cleanup("_report-template");
    }

    [Fact]
    public async Task An_example_language_or_repo_name_that_could_end_a_fence_or_a_title_is_refused_and_nothing_is_written()
    {
        const string repo = "CcInject";
        var language = "x\n```\n### RV-099 fake\n```y";

        await RefusedAsync("add", Add(repo, "Rule one", "all", example: new CodeRuleExampleRequest(language, "code", null)), 400);
        await RefusedAsync("add", Add("Evil\ntitle: injected", "Rule two", "all"), 400);
        await RefusedAsync("add", Add("a/b", "Rule three", "all"), 400);
        await RefusedAsync("update", new UpdateCodeRuleRequest(repo, "RV-001", null, null, null, new CodeRuleExampleRequest("a b", "code", null), "why"), 400);

        Assert.False(File.Exists(NotePath(repo)));
        Assert.Empty(Directory.GetFiles(Path.Combine(host.VaultRoot, "code-rules"), "Evil*"));
    }

    [Fact]
    public async Task Replacing_an_example_keeps_the_text_a_person_wrote_after_it()
    {
        const string repo = "CcExample";

        await PostAsync<ChangedCodeRule>("add", Add(repo, "Filter in the query", "Repositories", example: new CodeRuleExampleRequest("csharp", "old do", "old dont")));
        await File.WriteAllTextAsync(NotePath(repo), (await NoteAsync(repo)).Replace("\r\n", "\n").TrimEnd() + "\n\nA person's note after the example.\n\n---\n\nMore of their text.\n");

        await PostAsync<ChangedCodeRule>("update", new UpdateCodeRuleRequest(repo, "RV-001", null, null, null, new CodeRuleExampleRequest("csharp", "new do", null), "better sample"));

        var note = (await NoteAsync(repo)).Replace("\r\n", "\n");

        Assert.Contains("new do", note);
        Assert.DoesNotContain("old do", note);
        Assert.DoesNotContain("old dont", note);
        Assert.DoesNotContain("Don't:", note);
        Assert.Contains("```csharp\nnew do\n```\n\nA person's note after the example.\n\n---\n\nMore of their text.\n", note);

        Cleanup(repo);
    }

    [Fact]
    public async Task Editing_a_repo_rule_into_a_repeat_of_an_active_global_rule_is_refused_and_so_is_a_trimmed_part_that_repeats_one()
    {
        const string repo = "CcUpdateRepeat";

        DeleteGlobal();

        var global = await PostAsync<ChangedCodeRule>("add", Add(null, "Never log a token", "all", scope: "global"));

        await PostAsync<ChangedCodeRule>("add", Add(repo, "Name tests after behaviour", "Tests"));
        await PostAsync<ChangedCodeRule>("add", Add(repo, "Page every list", "all"));

        var update = await RefusedAsync("update", new UpdateCodeRuleRequest(repo, "RV-001", "NEVER log a token.", "all", null, null, "reworded"), 409);
        var appliesOnly = await RefusedAsync("update", new UpdateCodeRuleRequest(repo, "RV-002", "Never log a token", null, null, null, "reworded"), 409);
        var trimmedRepeat = await RefusedAsync("promote", new PromoteCodeRulesRequest("Tests", "Name a test after the behaviour", "all", "why", null, null, [new PromotedRepoRule(repo, "RV-002", "Never log a token")]), 409);

        Assert.Contains(global.Id, update);
        Assert.Contains(global.Id, appliesOnly);
        Assert.Contains(global.Id, trimmedRepeat);
        Assert.Contains("Name tests after behaviour", await NoteAsync(repo));
        Assert.DoesNotContain("Updated:", await NoteAsync(repo));
        Assert.DoesNotContain("Name a test after the behaviour", await File.ReadAllTextAsync(NotePath("global")));

        Cleanup(repo);
        DeleteGlobal();
    }

    [Fact]
    public async Task Running_a_promotion_again_after_it_stopped_part_way_finishes_it_without_a_second_global_rule_or_a_repeated_source()
    {
        const string one = "CcRetryA";
        const string two = "CcRetryB";

        DeleteGlobal();

        await PostAsync<ChangedCodeRule>("add", Add(one, "Name tests after behaviour", "Tests", source: "PR 1"));
        await PostAsync<ChangedCodeRule>("add", Add(two, "Name tests after behaviour in api tests", "Tests", source: "PR 2"));

        var secondBefore = await NoteAsync(two);
        var request = new PromoteCodeRulesRequest("Tests", "Name a test after the behaviour it checks", "Tests", "readable failures", null, null, [new PromotedRepoRule(one, "RV-001", null), new PromotedRepoRule(two, "RV-001", null)]);
        var first = await PostAsync<PromotedCodeRules>("promote", request);

        await File.WriteAllTextAsync(NotePath(two), secondBefore);

        var retry = await PostAsync<PromotedCodeRules>("promote", request);
        var again = await PostAsync<PromotedCodeRules>("promote", request);
        var global = (await File.ReadAllTextAsync(NotePath("global"))).Replace("\r\n", "\n");
        var repoNotes = (await NoteAsync(one)) + (await NoteAsync(two));

        Assert.Equal(["GR-001", "GR-001", "GR-001"], new[] { first.Id, retry.Id, again.Id });
        Assert.Single(System.Text.RegularExpressions.Regex.Matches(global, "### GR-"));
        Assert.Contains("- Source: PR 1; PR 2\n", global);
        Assert.Equal(2, System.Text.RegularExpressions.Regex.Matches(repoNotes, "replaced by GR-001").Count);
        Assert.Contains("replaced by GR-001", await NoteAsync(two));
        Assert.Single(System.Text.RegularExpressions.Regex.Matches(await NoteAsync(one), "replaced by GR-001"));

        Cleanup(one);
        Cleanup(two);
        DeleteGlobal();
    }

    private async Task<T> PostAsync<T>(string action, object request)
    {
        var result = await host.Host.PostJson(request, $"/api/vaults/{PowerLoomHost.Vault}/code-rules/{action}").Receive<T>();

        return result!;
    }

    private async Task<string> RefusedAsync(string action, object request, int status)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl($"/api/vaults/{PowerLoomHost.Vault}/code-rules/{action}");
            scenario.StatusCodeShouldBe(status);
        });

        return await result.ReadAsTextAsync();
    }

    private string NotePath(string name) => Path.Combine(host.VaultRoot, "code-rules", $"{name}.md");

    private Task<string> NoteAsync(string repo) => File.ReadAllTextAsync(NotePath(repo));

    private void Cleanup(string name)
    {
        if (File.Exists(NotePath(name)))
            File.Delete(NotePath(name));
    }

    private void DeleteGlobal() => Cleanup("global");

    private static AddCodeRuleRequest Add(string? repo, string rule, string appliesTo, string scope = "repo", string source = "chat with Dana", CodeRuleExampleRequest? example = null)
    {
        return new AddCodeRuleRequest(scope, repo, "Naming", rule, appliesTo, "because", source, example);
    }
}
