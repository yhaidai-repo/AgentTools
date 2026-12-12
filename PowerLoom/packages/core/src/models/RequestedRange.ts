// What a request's Range header asks of a file: all of it, one part (inclusive byte offsets), or a part it doesn't have.
export type RequestedRange = { kind: "whole" } | { kind: "part"; start: number; end: number } | { kind: "unsatisfiable" };
