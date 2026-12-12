import type { PbiDetail } from "../pbiPage/pbiDetail";
import type { AdoSettings } from "./AdoSettings";
import type { MetroStation } from "./MetroStation";
import type { ResultSet } from "./ResultSet";
import type { UserNotesView } from "./UserNotesView";

// What a PBI's page reads, for every app that shows it. `resultSets` is read for the Agents tab only and `userNotes`
// for the My notes tab only: the other tabs don't show them.
export interface PbiPageData {
  detail: PbiDetail;
  /** The vault's Azure DevOps settings; null when the integration is off. */
  ado: AdoSettings | null;
  stations: MetroStation[];
  changedAt: Date;
  /** Open human tasks and questions (not findings) that wait on the person. */
  waiting: number;
  /** The names of the vault's enabled repos: what the repo list can be saved with. */
  repoCatalog: string[];
  resultSets: ResultSet[] | null;
  userNotes: UserNotesView | null;
}
