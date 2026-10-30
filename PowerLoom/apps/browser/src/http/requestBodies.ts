import { isCaseName, isOwnerName } from "../cases/names";
import type { HttpRequestInput } from "../models/HttpRequestInput";
import type { OpenCaseRequest } from "../models/OpenCaseRequest";
import type { TypeRequest } from "../models/TypeRequest";
import { BadRequest } from "./BadRequest";

const METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"]);

export function openCaseRequest(body: Record<string, unknown>): OpenCaseRequest {
  const owner = text(body, "owner");
  const caseName = text(body, "case");

  if (!isOwnerName(owner)) {
    throw new BadRequest("Pass an owner (letters, digits, - and _).");
  }

  if (!isCaseName(caseName)) {
    throw new BadRequest("Pass a case name (letters, digits, . - and _; it names the recording's folder).");
  }

  return { owner, case: caseName, runId: typeof body.runId === "number" ? body.runId : null, allowedOrigins: texts(body, "allowedOrigins"), redact: texts(body, "redact") };
}

export function typeRequest(body: Record<string, unknown>): TypeRequest {
  return { element: text(body, "element"), target: text(body, "target"), text: text(body, "text"), submit: body.submit === true };
}

export function httpRequestInput(body: Record<string, unknown>): HttpRequestInput {
  const method = text(body, "method").toUpperCase();
  const url = text(body, "url");

  if (!METHODS.has(method)) {
    throw new BadRequest(`Use one of ${[...METHODS].join(", ")}.`);
  }

  if (!/^https?:\/\//i.test(url) || !URL.canParse(url)) {
    throw new BadRequest(`Not an absolute http(s) URL: ${url}`);
  }

  return { method, url, headers: headersOf(body.headers), body: optional(body, "body"), contentType: optional(body, "contentType"), allowedOrigins: texts(body, "allowedOrigins"), redact: texts(body, "redact") };
}

function text(body: Record<string, unknown>, name: string): string {
  const value = body[name];

  if (typeof value !== "string" || value.length === 0) {
    throw new BadRequest(`${name} is required`);
  }

  return value;
}

function optional(body: Record<string, unknown>, name: string): string | null {
  return typeof body[name] === "string" ? (body[name] as string) : null;
}

function texts(body: Record<string, unknown>, name: string): string[] {
  const value = body[name] ?? [];

  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new BadRequest(`${name} must be a list of strings`);
  }

  return value as string[];
}

function headersOf(value: unknown): Record<string, string> {
  if (value === undefined || value === null) {
    return {};
  }

  if (typeof value !== "object" || Object.values(value).some((item) => typeof item !== "string")) {
    throw new BadRequest("headers must map names to strings");
  }

  return value as Record<string, string>;
}
