import { AdoClient } from "./AdoClient";
import type { AdoConnection } from "./models/AdoConnection";
import type { AdoIteration } from "./models/AdoIteration";
import type { SprintChoice } from "./models/SprintChoice";

// Dated team sprints, newest first; null when ADO can't be reached, so the form falls back to a text field.
async function loadSprintOptions(connection: AdoConnection): Promise<AdoIteration[] | null> {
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
