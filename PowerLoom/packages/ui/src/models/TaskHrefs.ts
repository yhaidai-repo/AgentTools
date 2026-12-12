import type { ResultVersion } from "@powerloom/core/src/models/ResultVersion";
import type { SettingPageTarget } from "@powerloom/core/src/models/SettingPageTarget";
import type { Crumb } from "./Crumb";
import type { RunHrefs } from "./RunHrefs";

// Where the task and result views link to: each app routes to its own pages, so the shared components take the addresses
// as a prop (the run links, the task page and the PBI page are RunHrefs').
export interface TaskHrefs extends RunHrefs {
  /** The latest result of a kind (refinement, plan, build, design or estimate) a PBI has. */
  pbiResult: (adoId: number, kind: string) => string;
  /** A flow execution's page. */
  /** The execution's page in the Flow app; empty when there is none (Flow is not installed): the flow tags then show nothing. */
  execution: (executionId: string) => string;
  /** A file attached to a task. */
  attachment: (item: { id: string; pbiId: number | null }, attachmentId: number) => string;
  /** One result version's full page. */
  result: (version: Pick<ResultVersion, "kind" | "id">) => string;
  /** A review comment, on its pull request's review page. */
  review: (prId: number, commentId: string) => string;
  /** A vault's backlog note opened in Obsidian; null when the app does not know where the vault is. */
  note: (vault: string, path: string) => string | null;
  /** A file of the vault's docs opened in Obsidian. */
  doc: (vault: string, path: string) => string | null;
  /** A demonstration task's guide with its screenshots, as a download. */
  guideDownload: (itemId: string) => string;
  /** An image of a demonstration task's guide. */
  guideImage: (itemId: string, name: string) => string;
  /** A page of PowerLoom's settings a person's task points to, in the app that can show it. */
  settingPage: (target: SettingPageTarget) => string;
  /** Where a task's page sits, up to the page itself (the last crumb has no link). */
  crumbs: (task: { id: string; pbiId: number | null }) => Crumb[];
}
