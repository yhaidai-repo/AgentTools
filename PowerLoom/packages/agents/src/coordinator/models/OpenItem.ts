/** One open item of an Auto orchestrated execution as its Coordinator's run is shown it (PowerLoom's CoordinatorOpenItem): `raisedBy` is
 *  the task that raised it (a blocked task: itself), `personOnly` why no agent can act on it, or null; with the text and data it reads. */
export interface OpenItem {
  id: string;
  kind: string;
  title: string;
  status: string;
  raisedBy: string;
  personOnly: string | null;
  body: string | null;
  data: unknown;
}
