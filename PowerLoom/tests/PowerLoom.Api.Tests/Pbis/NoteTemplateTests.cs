using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Backlog;
using PowerLoom.Features.Pbis.Notes;
using PowerLoom.Features.Pbis.Notes.Templating;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Pbis;

public sealed class NoteTemplateFillTests
{
    private static readonly Dictionary<string, string> Values = new() { ["id"] = "PBI-1", ["parent"] = "", ["goal"] = NoteText.Empty, ["body"] = "Do it" };

    [Fact]
    public void A_block_stays_only_when_its_value_is_not_empty_and_a_name_without_a_value_stays_as_written()
    {
        var text = NoteTemplate.Fill("{{id}}{{?parent}} · From: {{parent}}{{/parent}}{{?goal}} · Goal: {{goal}}{{/goal}}{{?body}} · {{body}}{{/body}} {{typo}}", Values);

        Assert.Equal("PBI-1 · Do it {{typo}}", text);
    }

    [Fact]
    public void Every_default_template_exists_ends_with_the_notes_heading_and_keeps_to_its_few_placeholders()
    {
        foreach (var name in NoteTemplateNames.All)
        {
            var template = DefaultNoteTemplates.Of(name);

            Assert.EndsWith("## Notes\n\n", template);
            Assert.StartsWith("# {{id}} {{title}}\n", template);
            Assert.True(template.Split('\n').Length < 30, $"{name} is longer than it needs to be");
        }
    }
}

// The templates a backlog vault can override (`_templates/<name>.md`): PowerLoom's own defaults apply until a vault has a file,
// the user's file wins, and a re-render keeps what the user wrote under `## Notes` whichever template made the note.
[Collection(PowerLoomCollection.Name)]
public sealed class NoteTemplateTests(PowerLoomHost host)
{
    [Fact]
    public async Task The_defaults_apply_without_a_templates_folder_and_nothing_is_written_there()
    {
        var seed = new BacklogSeed(host);
        var (task, human) = await SeedAsync(seed);

        await RenderAsync(seed);

        var pbi = seed.ReadText(await PbiPathAsync(seed));
        var taskNote = seed.ReadText(await ItemPathAsync(task));
        var humanNote = seed.ReadText(await ItemPathAsync(human));

        Assert.Contains($"# PBI-{seed.Parent} Parent\n\nType: Product Backlog Item · State: Active\n\n## Description", pbi);
        Assert.Contains($"# {task} title of {task}\n\nPBI: [[PBI-{seed.Parent}]] · Status: open · Assignee: agent:research\n\n## Task\n\nWrite the note", taskNote);
        Assert.Contains($"# {human} title of {human}\n\nHuman task · PBI: [[PBI-{seed.Parent}]] · Status: open · Assignee: human\n\n## Task\n\nCheck the log\n\n## Answer\n\n_Answer in PowerLoom._\n\n<!-- powerloom:user-notes -->\n## Notes", humanNote);
        Assert.False(seed.Exists("_templates"));
    }

    [Fact]
    public async Task A_template_in_the_vault_overrides_each_default_and_a_bug_has_its_own()
    {
        var seed = new BacklogSeed(host);
        var (task, human) = await SeedAsync(seed);
        var bug = seed.Parent + 5;

        await AddBugAsync(seed, bug);
        seed.Write("_templates/pbi.md", "PBI TEMPLATE {{id}} {{facts}}\n\n## Notes\n");
        seed.Write("_templates/bug.md", "BUG TEMPLATE {{id}}\n\n## Notes\n");
        seed.Write("_templates/task.md", "TASK TEMPLATE {{id}} {{action}}\n\n## Notes\n");
        seed.Write("_templates/human-task.md", "HUMAN TEMPLATE {{id}} {{kind}}\n\n{{answer}}\n\n## Notes\n");
        seed.Write("_templates/result.md", "RESULT TEMPLATE {{id}} {{agent}}\n\n## Notes\n");
        await RenderAsync(seed, bug);

        Assert.Contains($"PBI TEMPLATE PBI-{seed.Parent} Type: Product Backlog Item", seed.ReadText(await PbiPathAsync(seed)));
        Assert.Contains($"BUG TEMPLATE PBI-{bug}", seed.ReadText(await PbiPathAsync(bug)));
        Assert.Contains($"TASK TEMPLATE {task} research", seed.ReadText(await ItemPathAsync(task)));
        Assert.Contains($"HUMAN TEMPLATE {human} Human task\n\n_Answer in PowerLoom._", seed.ReadText(await ItemPathAsync(human)));
        Assert.Contains("RESULT TEMPLATE RUN-", seed.ReadText(seed.Files().Single(file => file.StartsWith("pbi/") && file.EndsWith("/result.md"))));
    }

    [Fact]
    public async Task A_bug_follows_the_vaults_pbi_template_until_the_vault_has_a_bug_template()
    {
        var seed = new BacklogSeed(host);
        var bug = seed.Parent + 5;

        await SeedAsync(seed);
        await AddBugAsync(seed, bug);
        seed.Write("_templates/pbi.md", "PBI TEMPLATE {{id}}\n\n## Notes\n");
        await RenderAsync(seed, bug);

        Assert.Contains($"PBI TEMPLATE PBI-{bug}", seed.ReadText(await PbiPathAsync(bug)));

        seed.Write("_templates/bug.md", "BUG TEMPLATE {{id}}\n\n## Notes\n");
        await RenderAsync(seed, bug);

        Assert.Contains($"BUG TEMPLATE PBI-{bug}", seed.ReadText(await PbiPathAsync(bug)));
        Assert.Contains($"PBI TEMPLATE PBI-{seed.Parent}", seed.ReadText(await PbiPathAsync(seed)));
    }

    [Fact]
    public async Task The_pbi_template_older_versions_seeded_is_the_old_default_and_does_not_override()
    {
        var seed = new BacklogSeed(host);

        await SeedAsync(seed);
        seed.Write("_templates/pbi.md", DefaultNoteTemplates.Seeded(NoteTemplateNames.Pbi)!.Replace("\n", "\r\n"));
        await RenderAsync(seed);

        var pbi = seed.ReadText(await PbiPathAsync(seed));

        Assert.DoesNotContain("| Field | Value |", pbi);
        Assert.Contains("Type: Product Backlog Item", pbi);
    }

    [Fact]
    public async Task A_template_change_re_renders_every_note_and_keeps_the_notes_the_user_wrote()
    {
        var seed = new BacklogSeed(host);
        var (task, human) = await SeedAsync(seed);

        await RenderAsync(seed);

        foreach (var path in new[] { await PbiPathAsync(seed), await ItemPathAsync(task), await ItemPathAsync(human) })
            File.AppendAllText(Path.Combine(seed.Root, path), "\nthe user's own words\n\n### Their heading\n\n- a list\n");

        seed.Write("_templates/pbi.md", "CHANGED {{id}}\n\n{{description}}\n\n## Notes\n");
        seed.Write("_templates/task.md", "CHANGED {{id}}\n\n## Notes\n");
        seed.Write("_templates/human-task.md", "CHANGED {{id}}\n\n## Notes\n");
        await RenderAsync(seed);
        await RenderAsync(seed);

        foreach (var path in new[] { await PbiPathAsync(seed), await ItemPathAsync(task), await ItemPathAsync(human) })
        {
            var note = seed.ReadText(path);

            Assert.Contains("CHANGED ", note);
            Assert.EndsWith("## Notes\n\nthe user's own words\n\n### Their heading\n\n- a list\n", note);
            Assert.Equal(1, note.Split("<!-- powerloom:user-notes -->").Length - 1);
            Assert.Equal(1, note.Split("\n## Notes\n").Length - 1);
        }
    }

    [Fact]
    public async Task A_note_an_older_version_wrote_without_the_marker_keeps_its_notes_and_gets_the_marker()
    {
        var seed = new BacklogSeed(host);
        var (task, _) = await SeedAsync(seed);

        await RenderAsync(seed);

        var path = await ItemPathAsync(task);
        var old = seed.ReadText(path).Replace("<!-- powerloom:user-notes -->\n", "") + "\nwritten before the marker\n";

        seed.Write(path, old);
        await RenderAsync(seed);

        var note = seed.ReadText(path);

        Assert.EndsWith("<!-- powerloom:user-notes -->\n## Notes\n\nwritten before the marker\n", note);
    }

    private async Task<(string Task, string Human)> SeedAsync(BacklogSeed seed)
    {
        using var scope = await seed.OpenAsync();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var task = $"RT-{seed.Parent}-001";
        var human = $"HT-{seed.Parent}-001";

        db.WorkItems.Add(seed.Pbi(seed.Parent, "Parent"));
        await db.SaveChangesAsync();

        var taskRow = seed.Item(task, seed.Parent, ItemKinds.Research);
        var humanRow = seed.Item(human, seed.Parent, ItemKinds.Human);

        taskRow.Body = "Write the note";
        humanRow.Assignee = "human";
        humanRow.Body = "Check the log";
        db.LocalItems.AddRange(taskRow, humanRow);
        await db.SaveChangesAsync();

        var runId = await seed.RunAsync(db, seed.Parent, task);

        db.RunResults.Add(seed.Result(seed.Parent, task, runId));
        await db.SaveChangesAsync();

        return (task, human);
    }

    private async Task AddBugAsync(BacklogSeed seed, int adoId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var bug = seed.Pbi(adoId, "Crash on save");

        bug.Type = "Bug";
        db.WorkItems.Add(bug);
        await db.SaveChangesAsync();
    }

    private async Task RenderAsync(BacklogSeed seed, int? also = null)
    {
        using var scope = host.Host.Services.CreateScope();
        var renderer = scope.ServiceProvider.GetRequiredService<PbiNotesRenderer>();

        await renderer.RenderAsync(seed.Parent, CancellationToken.None);

        if (also is not null)
            await renderer.RenderAsync(also.Value, CancellationToken.None);
    }

    private Task<string> PbiPathAsync(BacklogSeed seed) => PbiPathAsync(seed.Parent);

    private async Task<string> PbiPathAsync(int adoId)
    {
        using var scope = host.Host.Services.CreateScope();

        return (await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().WorkItems.AsNoTracking().SingleAsync(row => row.AdoId == adoId)).VaultPath!;
    }

    private async Task<string> ItemPathAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return (await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(row => row.Id == id)).VaultPath!;
    }
}
