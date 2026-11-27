// One upload to read: its owner (the PBI or the task, one of the two), its ATT id and where the page starts.
export interface ReadAttachmentInput {
  pbiId?: number;
  taskId?: string;
  id: string;
  offset: number;
}
