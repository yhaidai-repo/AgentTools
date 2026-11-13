export interface FileRead {
  path: string;
  /** The lines asked for, each as `<line number>\t<text>`. */
  text: string;
  /** The lines the whole file has. */
  totalLines: number;
}
