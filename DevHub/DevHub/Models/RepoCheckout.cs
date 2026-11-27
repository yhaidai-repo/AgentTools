namespace DevSecrets.DevHub.Models;

// A repo of map.json: its key and the host checkout's folder.
public sealed record RepoCheckout(string Key, string Path);
