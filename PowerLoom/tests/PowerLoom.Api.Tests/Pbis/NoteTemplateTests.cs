using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Backlog;
using PowerLoom.Features.Pbis.Notes;
using PowerLoom.Features.Pbis.Notes.Templating;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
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
            Assert.True(template.Split('\n').Length < 50, $"{name} is longer than it needs to be");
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

    [Fact]
    public async Task A_question_note_is_the_short_template_with_the_package_collapsed_as_context()
    {
        var seed = new BacklogSeed(host);
        var (question, _, _) = await SeedPersonItemsAsync(seed);

        await RenderAsync(seed);

        var note = seed.ReadText(await ItemPathAsync(question));

        Assert.Contains($"# {question} title of {question}\n\nQuestion · PBI: [[PBI-{seed.Parent}]] · Status: open · Assignee: human\n\n## Question\n\nArchive after 7 or 30 days?\n\n## Why it matters\n\nThe job needs a cut-off.\n\n## Options\n\n- 7 days\n- 30 days (recommended)\n\n## Answer\n\n_Answer in PowerLoom._\n\n<details>\n<summary>Context</summary>\n\n**Handed off by** PT-1 (planning): answer this.\n\nResearch status: done.\n\n</details>\n\n<!-- powerloom:user-notes -->\n## Notes", note);
    }

    [Fact]
    public async Task A_question_from_before_the_template_renders_its_body_as_it_was_without_the_new_sections()
    {
        var seed = new BacklogSeed(host);
        var (_, oldQuestion, _) = await SeedPersonItemsAsync(seed);

        await RenderAsync(seed);

        var note = seed.ReadText(await ItemPathAsync(oldQuestion));

        Assert.Contains("## Question\n\n**Handed off by** PT-1: answer this.\n\n**Question:** Which way?\n\n## Answer", note);
        Assert.DoesNotContain("Why it matters", note);
        Assert.DoesNotContain("<details>", note);
        Assert.Contains("## Answer\n\n_Answer in PowerLoom._\n\n<!-- powerloom:user-notes -->\n## Notes", note);
    }

    [Fact]
    public async Task A_finding_note_is_finding_impact_suggested_action_and_evidence()
    {
        var seed = new BacklogSeed(host);
        var (_, _, finding) = await SeedPersonItemsAsync(seed);

        await RenderAsync(seed);

        var note = seed.ReadText(await ItemPathAsync(finding));

        Assert.Contains("Finding · PBI: [[PBI-", note);
        Assert.Contains("## Finding\n\nOrderArchiver skips orders without an expiry.\n\n## Impact\n\nThose orders stay open.\n\n## Suggested action\n\nArchive them after 30 days.\n\n## Evidence\n\n- RUN-812\n- shop/orders/expiry.md\n\n## Answer\n\n_Answer in PowerLoom._", note);
    }

    [Fact]
    public async Task A_question_and_a_finding_follow_their_own_vault_templates_not_the_human_task_one()
    {
        var seed = new BacklogSeed(host);
        var (question, _, finding) = await SeedPersonItemsAsync(seed);

        seed.Write("_templates/human-task.md", "HUMAN TEMPLATE {{id}}\n\n## Notes\n");
        seed.Write("_templates/question.md", "QUESTION TEMPLATE {{id}} {{question}}\n\n## Notes\n");
        seed.Write("_templates/finding.md", "FINDING TEMPLATE {{id}} {{impact}}\n\n## Notes\n");
        await RenderAsync(seed);

        Assert.Contains($"QUESTION TEMPLATE {question} Archive after 7 or 30 days?", seed.ReadText(await ItemPathAsync(question)));
        Assert.Contains($"FINDING TEMPLATE {finding} Those orders stay open.", seed.ReadText(await ItemPathAsync(finding)));
    }

    [Fact]
    public async Task A_human_task_made_by_a_hand_off_keeps_the_package_collapsed_as_context_and_one_without_it_has_none()
    {
        var seed = new BacklogSeed(host);
        var (_, plain) = await SeedAsync(seed);
        var handedOff = $"HT-{seed.Parent}-002";

        using (var scope = host.Host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            db.LocalItems.Add(Person(seed, handedOff, ItemKinds.Human, "Check the log", """{"handoffContext":"**Handed off by** PT-1 (planning): review this.\n\nResearch status: done."}"""));
            await db.SaveChangesAsync();
        }

        await RenderAsync(seed);

        var note = seed.ReadText(await ItemPathAsync(handedOff));

        Assert.Contains("## Task\n\nCheck the log\n\n## Answer\n\n_Answer in PowerLoom._\n\n<details>\n<summary>Context</summary>\n\n**Handed off by** PT-1 (planning): review this.\n\nResearch status: done.\n\n</details>\n\n<!-- powerloom:user-notes -->\n## Notes", note);
        Assert.DoesNotContain("<details>", seed.ReadText(await ItemPathAsync(plain)));
    }

    [Fact]
    public async Task A_question_only_the_user_decides_says_so_in_its_note()
    {
        var seed = new BacklogSeed(host);
        await SeedAsync(seed);
        var question = $"Q-{seed.Parent}-009";

        using (var scope = host.Host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            db.LocalItems.Add(Person(seed, question, ItemKinds.Question, "Which limit shows?", """{"userDecides":true}"""));
            await db.SaveChangesAsync();
        }

        await RenderAsync(seed);

        Assert.Contains("Which limit shows?\n\n**You decide:** Auto doesn't answer this question.", seed.ReadText(await ItemPathAsync(question)));
    }

    private async Task<(string Question, string OldQuestion, string Finding)> SeedPersonItemsAsync(BacklogSeed seed)
    {
        await SeedAsync(seed);

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var (question, oldQuestion, finding) = ($"Q-{seed.Parent}-001", $"Q-{seed.Parent}-002", $"F-{seed.Parent}-001");
        var rows = new[]
        {
            Person(seed, question, ItemKinds.Question, "Archive after 7 or 30 days?", """{"why":"The job needs a cut-off.","options":["7 days","30 days"],"recommended":"30 days","handoffContext":"**Handed off by** PT-1 (planning): answer this.\n\nResearch status: done."}"""),
            Person(seed, oldQuestion, ItemKinds.Question, "**Handed off by** PT-1: answer this.\n\n**Question:** Which way?", """{"options":[]}"""),
            Person(seed, finding, ItemKinds.Finding, "OrderArchiver skips orders without an expiry.", """{"type":"issue","impact":"Those orders stay open.","action":"Archive them after 30 days.","evidence":["RUN-812","shop/orders/expiry.md"]}"""),
        };

        db.LocalItems.AddRange(rows);
        await db.SaveChangesAsync();

        return (question, oldQuestion, finding);
    }

    private static LocalItem Person(BacklogSeed seed, string id, string kind, string body, string data)
    {
        var item = seed.Item(id, seed.Parent, kind, data: data);

        item.Assignee = "human";
        item.Body = body;

        return item;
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
