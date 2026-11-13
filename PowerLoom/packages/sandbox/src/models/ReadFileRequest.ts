export interface ReadFileRequest {
  path: string;
  /** The first line to show, 1-based; the first line when left out. */
  offset?: number;
  /** The most lines to show; a default number of lines when left out. */
  limit?: number;
}
