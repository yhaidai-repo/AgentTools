// One sqlcmd run: whether it ended well and everything it printed.
export interface SqlRun {
  ok: boolean;
  output: string;
}
