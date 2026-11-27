namespace DevSecrets.DevHub.Models;

// A project DevHub can run: its key, the folder of its manifest.json and map.json, and where its stack keeps files.
public sealed record ProjectContext(string Key, string Directory, string StackDir);
