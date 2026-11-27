// An item with its files and the results of its runs, as TASK-<id> reads it in one query.
export interface TaskRefRow {
  id: string;
  kind: string;
  status: string;
  priority: number | null;
  title: string;
  pbiId: number | null;
  parentId: string | null;
  body: string | null;
  resolution: string | null;
  data: unknown;
  createdAt: Date;
  closedAt: Date | null;
  attachments: { id: number; fileName: string }[];
  results: { id: number; runId: number | null }[];
}
