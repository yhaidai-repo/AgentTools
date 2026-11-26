namespace DevSecrets.DevHub.Models;

// A checkout on this PC that may be built from: its real folder, the branch and commit it is on and its repository's
// git folder.
public sealed record CheckoutFolder(string Path, string Branch, string Commit, string GitCommonDir);
