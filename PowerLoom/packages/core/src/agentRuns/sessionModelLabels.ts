import { modelLabelOf } from "../modelLabel";
import type { RunSessionTrace } from "../models/RunSessionTrace";

/** The trace's sessions with each model named as the catalog labels it. Server side only: the browser bundle cannot import the catalog's package. */
export function labelSessionModels(trace: RunSessionTrace): RunSessionTrace {
  const sessions = trace.sessions.map((session) => ({ ...session, modelLabel: session.model ? modelLabelOf(session.model) : null }));

  return { ...trace, sessions };
}
