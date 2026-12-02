import { logEntryView } from "../logs/logEntryView";
import type { LogEntryRow } from "../models/LogEntryRow";
import type { LogEntryView } from "../models/LogEntryView";
import type { TextCleaner } from "../models/TextCleaner";

/** A logged warning or error as a report carries it: its text redacted and cut to `maxChars`. */
export function diagnosticLog(row: LogEntryRow, clean: TextCleaner, maxChars: number): LogEntryView {
  return { ...logEntryView(row), message: clean(row.message, maxChars) };
}

export function optional(text: string | null, clean: (text: string) => string): string | null {
  return text === null ? null : clean(text);
}
