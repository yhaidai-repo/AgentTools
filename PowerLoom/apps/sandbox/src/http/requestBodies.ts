import type { BackgroundRequest, CommandRequest, EditRequest, FeedCredential, OpenSandboxRequest, PackageAddition, ReadFileRequest, SandboxWorktree, SessionStartRequest, StdinRequest, WriteFileRequest } from "@powerloom/sandbox";
import { BadRequest } from "./BadRequest";

// The bodies the routes take, checked field by field: a wrong one is a 400 naming the field.
export function openRequest(body: Record<string, unknown>): OpenSandboxRequest {
  return { owner: text(body, "owner"), ttlMinutes: positive(body, "ttlMinutes"), image: optionalText(body, "image"), packageCache: optionalText(body, "packageCache"), ...worktreeOf(body.worktree), ...(body.scratch === true ? { scratch: true } : {}) };
}

function worktreeOf(value: unknown): { worktree?: SandboxWorktree } {
  if (value === undefined || value === null) {
    return {};
  }

  if (typeof value !== "object") {
    throw new BadRequest("worktree must be an object");
  }

  const fields = value as Record<string, unknown>;

  return { worktree: { path: text(fields, "path"), runRepo: text(fields, "runRepo"), objectsDir: text(fields, "objectsDir"), ...(fields.readOnly === true ? { readOnly: true } : {}) } };
}

export function commandRequest(body: Record<string, unknown>): CommandRequest {
  return { command: text(body, "command"), cwd: optionalText(body, "cwd"), timeoutMs: positive(body, "timeoutMs"), callId: callIdOf(body.callId), env: envOf(body.env), ...(body.plain === true ? { plain: true } : {}) };
}

export function backgroundRequest(body: Record<string, unknown>): BackgroundRequest {
  return { command: text(body, "command"), cwd: optionalText(body, "cwd"), env: envOf(body.env), yieldMs: positive(body, "yieldMs"), maxChars: positive(body, "maxChars") };
}

// The names of calls that can be cancelled become part of a file name in the sandbox.
const CALL_ID = /^[A-Za-z0-9_-]{1,64}$/;
// What the runner may set for one call: the commit identity and GSD's settings. Nothing that changes what runs (PATH, LD_*, BASH_ENV...).
const CALL_VARIABLE = /^(?:GIT_AUTHOR_NAME|GIT_AUTHOR_EMAIL|GIT_COMMITTER_NAME|GIT_COMMITTER_EMAIL|GSD_[A-Z0-9_]+)$/;

export function callIdOf(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value !== "string" || !CALL_ID.test(value)) {
    throw new BadRequest("callId must be 1 to 64 letters, digits, _ or -");
  }

  return value;
}

export function envOf(value: unknown): Record<string, string> | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "object" || Array.isArray(value)) {
    throw new BadRequest("env must be an object of strings");
  }

  const entries = Object.entries(value as Record<string, unknown>);
  const refused = entries.find(([name, text]) => !CALL_VARIABLE.test(name) || typeof text !== "string" || text.includes("\0"));

  if (refused) {
    throw new BadRequest(`env ${refused[0]} is not a variable a call may set (git author and committer, GSD_*)`);
  }

  return Object.fromEntries(entries) as Record<string, string>;
}

export function sessionStartRequest(body: Record<string, unknown>): SessionStartRequest {
  return { command: text(body, "command"), cwd: optionalText(body, "cwd"), yieldMs: positive(body, "yieldMs"), maxChars: positive(body, "maxChars") };
}

export function stdinRequest(body: Record<string, unknown>): StdinRequest {
  return { chars: text(body, "chars", true), yieldMs: positive(body, "yieldMs"), maxChars: positive(body, "maxChars") };
}

export function patchText(body: Record<string, unknown>): string {
  return text(body, "patch");
}

export function editRequest(body: Record<string, unknown>): EditRequest {
  return { path: text(body, "path"), oldString: text(body, "oldString", true), newString: text(body, "newString", true), replaceAll: body.replaceAll === true };
}

export function readFileRequest(body: Record<string, unknown>): ReadFileRequest {
  return { path: text(body, "path"), ...optionalPositiveInteger(body, "offset"), ...optionalPositiveInteger(body, "limit") };
}

export function writeFileRequest(body: Record<string, unknown>): WriteFileRequest {
  return { path: text(body, "path"), content: text(body, "content", true) };
}

export function feedCredentialsOf(value: unknown): FeedCredential[] {
  return listOf(value, "feed credentials").map((item) => {
    const fields = objectOf(item, "a feed credential");

    return { urlPrefixes: textsOf(fields.urlPrefixes, "urlPrefixes"), username: text(fields, "username", true), password: text(fields, "password", true) };
  });
}

export function packageHostsOf(value: unknown): string[] {
  return textsOf(value, "package hosts");
}

export function packageAdditionsOf(value: unknown): PackageAddition[] {
  return listOf(value, "package additions").map((item) => {
    const fields = objectOf(item, "a package addition");

    return { project: text(fields, "project"), id: text(fields, "id"), ...(fields.version === undefined ? {} : { version: text(fields, "version") }) };
  });
}

function listOf(value: unknown, what: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new BadRequest(`${what} must be a list`);
  }

  return value;
}

function objectOf(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new BadRequest(`${what} must be an object`);
  }

  return value as Record<string, unknown>;
}

function textsOf(value: unknown, what: string): string[] {
  const items = listOf(value, what);

  if (!items.every((item) => typeof item === "string")) {
    throw new BadRequest(`${what} must be a list of strings`);
  }

  return items as string[];
}

function text(body: Record<string, unknown>, field: string, mayBeEmpty = false): string {
  const value = body[field];

  if (typeof value !== "string" || (!mayBeEmpty && value.length === 0)) {
    throw new BadRequest(`${field} must be a ${mayBeEmpty ? "" : "non-empty "}string`);
  }

  return value;
}

function optionalPositiveInteger<Field extends "offset" | "limit">(body: Record<string, unknown>, field: Field): { [Key in Field]?: number } {
  const value = body[field];

  if (value === undefined || value === null) {
    return {};
  }

  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new BadRequest(`${field} must be a positive integer`);
  }

  return { [field]: value } as { [Key in Field]?: number };
}

function optionalText(body: Record<string, unknown>, field: string): string | undefined {
  return body[field] === undefined || body[field] === null || body[field] === "" ? undefined : text(body, field);
}

function positive(body: Record<string, unknown>, field: string): number {
  const value = body[field];

  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new BadRequest(`${field} must be a positive number`);
  }

  return value;
}
