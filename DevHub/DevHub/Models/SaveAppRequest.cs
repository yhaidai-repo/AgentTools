using System.Text.Json.Nodes;

namespace DevSecrets.DevHub.Models;

// PUT /config/apps/{name}: the resource fields of manifest.json to change, as the file holds them. A field left out stays;
// one sent empty (null, "", [], {}) is removed. Its links (URL, key, user) are named values per environment ("<app>-url" in
// values.local.json, values.dev.json, …), edited as values. IsNew: Add app, refused when the name is taken.
public sealed record SaveAppRequest(JsonObject? Fields, bool IsNew = false);
