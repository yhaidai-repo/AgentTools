namespace DevSecrets.DevHub.Models;

// Processes found running from a folder, and how many of them could not be ended.
public sealed record ProcessSweep(int Found, int Surviving);
