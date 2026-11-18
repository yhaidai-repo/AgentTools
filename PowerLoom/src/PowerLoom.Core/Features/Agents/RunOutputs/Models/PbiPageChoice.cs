namespace PowerLoom.Features.Agents.RunOutputs.Models;

// `By` is the agent that found the page ("refinement", "research").
public sealed record PbiPageChoice(string Url, string Title, string Why, string By);
