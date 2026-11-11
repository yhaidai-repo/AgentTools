namespace PowerLoom.Contracts;

// What preparing a PBI does. Full: its note, the status that follows and a task of the stage. NoteOnly: the note alone, for a bug
// no task holds (the flows' ado.newBug event, or one a flow execution found): it never moves to refinement without a task. The values
// are pinned: a message queued before the deploy that removed Batched (1) carries a number.
public enum PrepareMode
{
    Full = 0,
    NoteOnly = 2,
}
