namespace PowerLoom.Contracts;

// What preparing a PBI does. Full: its note, the status that follows and a task of the stage. Batched: the note and the status,
// for a bug whose refinement task is its parent's batch task (QueueBugBatch), which already holds it. NoteOnly: the note alone,
// for a bug no task holds (Flow's, or one a flow execution found): it never moves to refinement without a task.
public enum PrepareMode
{
    Full,
    Batched,
    NoteOnly,
}
