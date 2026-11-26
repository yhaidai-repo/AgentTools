using System.Text.Json.Serialization;

namespace PowerLoom.Domain.Tasks.Models;

// One decision a run recorded; `Assumption` is one it took without a person, as on an Auto run. `Resolved` names the open item an Auto
// orchestrated flow's Coordinator answered, dismissed or re-ran in a person's place (CoordinatorResolution); null for any other decision.
public sealed record CoordinationDecision(string What, string Why, bool Assumption, long RunId, DateTime At, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] CoordinatorAction? Resolved = null);
