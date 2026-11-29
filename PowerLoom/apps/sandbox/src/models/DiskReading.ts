// What a measurement of the sandbox's disk says: `over` the cap (the sandbox is stopped, for `reason`), `unknown` (it could not be measured), or `gone` (Docker has no such container).
export type DiskReading = { kind: "within" } | { kind: "over"; reason: string } | { kind: "unknown"; reason: string } | { kind: "gone" };
