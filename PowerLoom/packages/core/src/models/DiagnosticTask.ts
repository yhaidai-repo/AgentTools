import type { LogEntryView } from "./LogEntryView";

/** One of the tasks a problem report names, with what the services logged about it. */
export interface DiagnosticTask {
  id: string;
  kind: string;
  title: string;
  status: string;
  logs: LogEntryView[];
}
