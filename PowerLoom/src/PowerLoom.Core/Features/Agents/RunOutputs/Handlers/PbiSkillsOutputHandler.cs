using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs.Models;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// Refinement's recommended skills replace the PBI's list only until the user saved one.
public sealed class PbiSkillsOutputHandler : IRunOutputHandler
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public string Kind => "pbi-skills";

    public bool NeedsRun => false;

    public bool IsJournaled => false;

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<PbiSkillsOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var skills = read.Value;
        var list = JsonSerializer.Serialize(skills.Skills.Select(skill => new { name = skill.Name, reason = skill.Reason, by = "agent" }), Json);
        var saved = await context.Db.Database.ExecuteSqlAsync($"update work_item set skills = {list}::jsonb where ado_id = {skills.AdoId} and skills_edited_at is null", cancellation);

        if (saved > 0)
            context.SettingsPbis.Add(skills.AdoId);

        return Outcome<AppliedOutput>.Success(AppliedOutput.Of(new { saved = saved > 0 }));
    }
}
