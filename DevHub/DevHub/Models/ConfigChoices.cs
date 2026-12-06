namespace DevSecrets.DevHub.Models;

// GET /config/choices: what the app editor offers to pick from: the repos of map.json and the hooks of manifest.json.
public sealed record ConfigChoices(string[] Repos, string[] Hooks);
