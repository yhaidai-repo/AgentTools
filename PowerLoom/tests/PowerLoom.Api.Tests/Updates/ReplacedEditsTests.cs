using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using PowerLoom.Features.Skills;
using PowerLoom.Features.Status;
using PowerLoom.Features.Status.Models;
using PowerLoom.Features.Updates;
using PowerLoom.Features.Updates.Models;
using PowerLoom.Infrastructure.AgentConfig;
using PowerLoom.Infrastructure.Skills;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Updates;

[Collection(PowerLoomCollection.Name)]
public sealed class ReplacedEditsTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string StatusPath = "/api/update";
    private const string DismissPath = "/api/update/replaced-edits/dismiss";
    private const string Agent = "replaced-edits-agent";
    private const string Skill = "replaced-edits-skill";
    private const string TimeFormat = "yyyy-MM-dd'T'HH:mm:ss.fff'Z'";
    private const string ShippedText = "---\ndescription: The skill\n---\n\n# Shipped v1\n";
    private const string ShippedTextV2 = "---\ndescription: The skill\n---\n\n# Shipped v2\n";
    private const string EditedText = "---\ndescription: The skill\n---\n\n# My own\n";

    private string Own => Path.Combine(host.SkillsRoot, "replaced-edits-own");

    private string Shipped => Path.Combine(host.SkillsRoot, "replaced-edits-image");

    public Task InitializeAsync() => ResetAsync();

    public Task DisposeAsync() => ResetAsync();

    [Fact]
    public async Task A_customised_prompt_a_new_shipped_prompt_replaced_is_listed_with_its_history()
    {
        await StoreAgentAsync(NoteJson(["prompt"], ["prompt"]));

        var edit = Assert.Single(await ReplacedEditsAsync());

        Assert.Equal("Planner prompt", edit.Label);
        Assert.Equal("saved in history", edit.Kept);
        Assert.Equal($"/agents/{Agent}/config", edit.Href);
    }

    [Fact]
    public async Task Other_edited_fields_are_listed_as_not_kept_and_unedited_replaced_fields_are_not_listed()
    {
        await StoreAgentAsync(NoteJson(["prompt", "skills", "description"], ["skills"]));

        var edit = Assert.Single(await ReplacedEditsAsync());

        Assert.Equal("Planner (skills)", edit.Label);
        Assert.Equal("not kept", edit.Kept);
    }

    [Fact]
    public async Task A_replacement_without_a_customisation_lists_nothing()
    {
        await StoreAgentAsync(NoteJson(["description", "prompt"], []));

        Assert.Empty(await ReplacedEditsAsync());
    }

    [Fact]
    public async Task A_note_an_older_version_wrote_lists_nothing()
    {
        await StoreAgentAsync($$"""{"fields":["prompt"],"at":"{{DateTime.UtcNow.ToString(TimeFormat)}}"}""");

        Assert.Empty(await ReplacedEditsAsync());
    }

    [Fact]
    public async Task A_replaced_framework_is_listed_with_its_history()
    {
        await SetFrameworkReplacedAsync();

        var edit = Assert.Single(await ReplacedEditsAsync());

        Assert.Equal("the agent framework", edit.Label);
        Assert.Equal("saved in history", edit.Kept);
    }

    [Fact]
    public async Task A_customised_skill_a_new_shipped_text_replaced_is_listed_with_its_revision()
    {
        await WriteSkillAsync(Shipped, ShippedText);
        await WriteSkillAsync(Own, EditedText);

        await RefreshSkillsAsync();

        var edit = Assert.Single(await ReplacedEditsAsync());
        Assert.Equal($"skill {Skill}", edit.Label);
        Assert.Equal("saved as a revision", edit.Kept);
        Assert.Equal($"/skills/{Skill}", edit.Href);
    }

    [Fact]
    public async Task A_skill_nobody_edited_lists_nothing_even_when_its_shipped_text_changes()
    {
        await WriteSkillAsync(Shipped, ShippedText);
        await RefreshSkillsAsync();
        await WriteSkillAsync(Shipped, ShippedTextV2);

        await RefreshSkillsAsync();

        Assert.Empty(await ReplacedEditsAsync());
    }

    [Fact]
    public async Task Dismissing_clears_the_list_until_something_is_replaced_again()
    {
        await StoreAgentAsync(NoteJson(["prompt"], ["prompt"]));
        await SetFrameworkReplacedAsync();
        await WriteSkillAsync(Shipped, ShippedText);
        await WriteSkillAsync(Own, EditedText);
        await RefreshSkillsAsync();
        var before = await ReplacedEditsAsync();

        var dismissed = await host.Host.PostJson(new { }, DismissPath).Receive<UpdateStatus>();
        var after = await ReplacedEditsAsync();
        await StoreAgentAsync(NoteJson(["prompt"], ["prompt"], DateTime.UtcNow.AddMinutes(1)));

        Assert.Equal(3, before.Count);
        Assert.DoesNotContain(dismissed!.ReplacedEdits, IsOfThisTest);
        Assert.Empty(after);
        Assert.Single(await ReplacedEditsAsync());
    }

    [Fact]
    public async Task The_dashboard_has_an_attention_item_with_links_until_the_edits_are_dismissed()
    {
        await StoreAgentAsync(NoteJson(["prompt"], ["prompt"]));

        var attention = (await host.Host.GetAsJson<SystemStatus>("/api/status"))!.Attention.Single(item => item.Component == AttentionRules.ReplacedEditsComponent);
        await host.Host.PostJson(new { }, DismissPath).Receive<UpdateStatus>();
        var dismissed = (await host.Host.GetAsJson<SystemStatus>("/api/status"))!.Attention;

        Assert.Contains("Planner prompt (saved in history)", attention.Message);
        Assert.Equal($"/agents/{Agent}/config", Assert.Single(attention.Links!).Href);
        Assert.DoesNotContain(dismissed, item => item.Component == AttentionRules.ReplacedEditsComponent);
    }

    private async Task<IReadOnlyList<ReplacedEdit>> ReplacedEditsAsync()
    {
        var status = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        return status!.ReplacedEdits.Where(IsOfThisTest).ToList();
    }

    private static bool IsOfThisTest(ReplacedEdit edit)
    {
        return edit.Href.Contains(Agent) || edit.Href.Contains(Skill) || edit.Href == ReplacedAgentEdits.FrameworkHref;
    }

    private static string NoteJson(string[] fields, string[] edited, DateTime? at = null)
    {
        var time = (at ?? DateTime.UtcNow).ToString(TimeFormat);

        return $$"""{"fields":[{{Quoted(fields)}}],"edited":[{{Quoted(edited)}}],"at":"{{time}}"}""";
    }

    private static string Quoted(string[] values) => string.Join(",", values.Select(value => $"\"{value}\""));

    private Task StoreAgentAsync(string note) => WithDbAsync(async db =>
    {
        var definition = $$$"""{"id":"{{{Agent}}}","label":"Planner","enabled":true,"waitFor":[],"model":{"provider":"anthropic","model":"m"},"shipped":{"note":{{{note}}}}}""";

        await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Agent}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
    });

    // Merged into the stored settings, so the other tests' pause and limits stay.
    private Task SetFrameworkReplacedAsync() => WithDbAsync(async db =>
    {
        var value = $$"""{"paused":false,"pausedUntil":null,"dailyBudgetUsd":10,"frameworkReplacedAt":"{{DateTime.UtcNow.ToString(TimeFormat)}}"}""";

        await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.global (id, value) VALUES (1, {value}::jsonb) ON CONFLICT (id) DO UPDATE SET value = agent_config.global.value || excluded.value");
    });

    private async Task WriteSkillAsync(string root, string content)
    {
        Directory.CreateDirectory(Path.Combine(root, Skill));
        await File.WriteAllTextAsync(Path.Combine(root, Skill, "SKILL.md"), content);
    }

    private Task RefreshSkillsAsync() => WithDbAsync(async db =>
    {
        var options = Options.Create(new SkillsOptions { Folders = [Own], Editable = Own, Shipped = Shipped });
        var files = new SkillFiles(new SkillFolders(db, options), options);
        var refresher = new ShippedSkillsRefresher(db, files, options, new ReplacedEditsStore(db, new AgentConfigReader(db), TimeProvider.System), NullLogger<ShippedSkillsRefresher>.Instance);

        await refresher.RefreshAsync(CancellationToken.None);
    });

    private Task ResetAsync() => WithDbAsync(async db =>
    {
        DeleteFolder(Own);
        DeleteFolder(Shipped);
        await GlobalSettings.DeleteAsync(db, ReplacedEditsStore.Key, CancellationToken.None);
        await GlobalSettings.DeleteAsync(db, ShippedSkillsRefresher.SettingKey, CancellationToken.None);
        await db.SkillRevisions.Where(row => row.Name == Skill).ExecuteDeleteAsync();
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Agent}");
        await db.Database.ExecuteSqlAsync($"UPDATE agent_config.global SET value = value - 'frameworkReplacedAt' WHERE id = 1");
    });

    private static void DeleteFolder(string folder)
    {
        if (Directory.Exists(folder))
            Directory.Delete(folder, recursive: true);
    }

    private async Task WithDbAsync(Func<PowerLoomDbContext, Task> action)
    {
        using var scope = host.Host.Services.CreateScope();

        await action(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }
}
