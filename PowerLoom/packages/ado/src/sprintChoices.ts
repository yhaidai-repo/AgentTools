import { AdoClient } from "./AdoClient";
import type { AdoConnection } from "./models/AdoConnection";
import type { AdoIteration } from "./models/AdoIteration";
import type { KeptSprints } from "./models/KeptSprints";
import type { SprintChoice } from "./models/SprintChoice";

// Sprints change a few times a month, but the Backlog re-renders every 10 seconds: Azure DevOps is asked at most once per
// window and team. An unreachable ADO isn't kept, so the next render tries again.
const SPRINTS_KEPT_MS = 5 * 60 * 1000;
const keptSprints = new Map<string, KeptSprints>();

// Dated team sprints, newest first; null when ADO can't be reached, so the form falls back to a text field.
async function loadSprintOptions(connection: AdoConnection): Promise<AdoIteration[] | null> {
  const key = teamKeyOf(connection);
  const kept = keptSprints.get(key);

  if (kept && kept.until > Date.now()) {
    return kept.sprints;
  }

  const sprints = await fetchSprintOptions(connection);

  if (sprints) {
    keptSprints.set(key, { sprints, until: Date.now() + SPRINTS_KEPT_MS });
  }

  return sprints;
}

function teamKeyOf(connection: AdoConnection): string {
  return [connection.orgUrl, connection.project, connection.team].join("|");
}

async function fetchSprintOptions(connection: AdoConnection): Promise<AdoIteration[] | null> {
  try {
    const iterations = await new AdoClient(connection).getIterations(false);

    return iterations
      .filter((iteration) => iteration.startDate !== null)
      .sort((a, b) => (b.startDate ?? "").localeCompare(a.startDate ?? ""));
  } catch {
    return null;
  }
}

// The sprint choices of the Settings and Backlog sync forms; null without a configured connection.
export async function loadSprintChoices(connection: AdoConnection | null): Promise<SprintChoice[] | null> {
  if (!connection) {
    return null;
  }

  const sprints = await loadSprintOptions(connection);

  return sprints?.map((sprint) => ({ path: sprint.path, label: `${sprint.path} (${sprint.timeFrame ?? "?"})` })) ?? null;
}
