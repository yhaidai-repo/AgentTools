namespace PowerLoom.Persistence.Items.Models;

/// <summary>One action a task can have: the stored kind and the label people see.</summary>
public sealed record TaskAction(string Kind, string Label);
