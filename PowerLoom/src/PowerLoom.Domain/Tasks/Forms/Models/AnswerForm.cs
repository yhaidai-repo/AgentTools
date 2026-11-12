namespace PowerLoom.Domain.Tasks.Forms.Models;

// What a human task, question or finding asks the person to fill in: a short list of preset controls.
public sealed record AnswerForm(IReadOnlyList<FormField> Fields);
