// Why a copy stopped before its end: a cap on documents, on bytes, the time limit, or an error.
export type SeedStop = "documents" | "bytes" | "time" | "error";
