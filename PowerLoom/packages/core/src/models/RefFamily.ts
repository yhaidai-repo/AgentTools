// The reference families agents and chats read with read_ref (plan AB, one reference scheme): PBI, TASK, RUN, FX and ATT,
// FACT (a project's fact in the docs vault), plus DRAFT, TC and RESULT, which stay readable (RESULT only for results stored before RUN refs, or whose run is gone).
export type RefFamily = "PBI" | "TASK" | "RUN" | "FX" | "ATT" | "FACT" | "DRAFT" | "TC" | "RESULT";
