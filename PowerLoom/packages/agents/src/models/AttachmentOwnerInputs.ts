// read_attachment's two owner inputs as a run's tool fixes them: both are always set, one of them undefined.
export type AttachmentOwnerInputs = {
  pbiId: number | undefined;
  taskId: string | undefined;
};
