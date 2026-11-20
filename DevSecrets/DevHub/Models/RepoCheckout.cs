namespace DevSecrets.DevHub.Models;

// A repo of map.json: its key (the name the stack scripts use) and the host checkout's folder.
public sealed record RepoCheckout(string Key, string Path);
