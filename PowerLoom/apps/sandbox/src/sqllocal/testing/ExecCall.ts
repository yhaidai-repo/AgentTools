// One exec the module ran in a container: what the fake Docker records and hands to its responder.
export interface ExecCall {
  container: string;
  argv: string[];
  env: string[];
  user: string | undefined;
  stdin: string;
}
