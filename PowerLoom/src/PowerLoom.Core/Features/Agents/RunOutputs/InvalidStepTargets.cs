using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks.HumanSteps;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Agents.RunOutputs;

// A person's task a run writes with a PowerLoom step must say what the step changes: a step without a valid target would show the person
// nothing to act on, so the whole commit is refused and the agent corrects it.
public static class InvalidStepTargets
{
    public static Problem? ProblemOf(IEnumerable<ItemSpec> items)
    {
        foreach (var item in items.Where(item => item.Kind == ItemKinds.Human))
        {
            var problem = HumanStepTargets.ProblemOf(item.Data);

            if (problem is not null)
                return Problem.Invalid($"The task \"{item.Title}\": {problem.Detail}");
        }

        return null;
    }
}
