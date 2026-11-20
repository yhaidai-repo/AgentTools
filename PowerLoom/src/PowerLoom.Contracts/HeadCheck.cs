namespace PowerLoom.Contracts;

// What a pull request's head check found: a line for the user (`Note`: the head moved, or ADO couldn't be asked, and the review is
// queued anyway), or the reason the review must not be queued (`Refusal`: the PR is completed or abandoned). Both null: nothing to say.
public sealed record HeadCheck(string? Note = null, string? Refusal = null);
