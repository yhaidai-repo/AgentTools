import { request as httpRequest, type ClientRequest, type IncomingMessage, type OutgoingHttpHeaders } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP, type Socket } from "node:net";
import { connect as tlsConnect } from "node:tls";
import type { HttpAnswer } from "../models/HttpAnswer";
import type { HttpRequestInput } from "../models/HttpRequestInput";
import type { Outcome } from "../models/Outcome";
import { redact } from "./redact";

const MAX_BODY_CHARS = 60_000;
// More than this is not an answer an agent reads; the rest is dropped before it is held in memory.
const MAX_READ_BYTES = 4 * 1024 * 1024;
const TIMEOUT_MS = 90_000;
const FORWARDED_RESPONSE_HEADERS = ["content-type", "location", "www-authenticate"];

export interface ProxyRoute {
  url: URL;
  authorization: string;
}

// An agent's API call (http_request) through the egress proxy with the case pass's origins, so it reaches what the
// browser reaches and nothing else. Local services use dev certificates: HTTPS isn't verified, the proxy decides where
// the call may go. The answer is cut and has every given secret replaced.
export async function sendHttpRequest(input: HttpRequestInput, proxy: ProxyRoute): Promise<Outcome<HttpAnswer>> {
  const url = new URL(input.url);
  const headers = headersOf(input, url);
  const sent = url.protocol === "https:" ? await viaTunnel(url, input, headers, proxy) : await viaForward(url, input, headers, proxy);

  if (!sent.ok) {
    return sent;
  }

  return { ok: true, value: await answerOf(sent.value, input.redact) };
}

function viaForward(url: URL, input: HttpRequestInput, headers: OutgoingHttpHeaders, proxy: ProxyRoute): Promise<Outcome<IncomingMessage>> {
  const request = httpRequest({ host: proxy.url.hostname, port: proxy.url.port || 80, method: input.method, path: url.href, headers: { ...headers, "Proxy-Authorization": proxy.authorization } });

  return sendBody(request, input.body);
}

async function viaTunnel(url: URL, input: HttpRequestInput, headers: OutgoingHttpHeaders, proxy: ProxyRoute): Promise<Outcome<IncomingMessage>> {
  const tunnel = await openTunnel(url, proxy);

  if (!tunnel.ok) {
    return tunnel;
  }

  const servername = isIP(url.hostname) ? undefined : url.hostname;
  const secure = tlsConnect({ socket: tunnel.value, servername, rejectUnauthorized: false });
  const request = httpsRequest({ host: url.hostname, port: url.port || 443, method: input.method, path: `${url.pathname}${url.search}`, headers, createConnection: () => secure });

  return sendBody(request, input.body);
}

function openTunnel(url: URL, proxy: ProxyRoute): Promise<Outcome<Socket>> {
  const target = `${url.hostname}:${url.port || 443}`;
  const request = httpRequest({ host: proxy.url.hostname, port: proxy.url.port || 80, method: "CONNECT", path: target, headers: { Host: target, "Proxy-Authorization": proxy.authorization } });

  return new Promise((resolve, reject) => {
    request.on("connect", (answer: IncomingMessage, socket: Socket) => resolve(tunnelOutcome(answer, socket, target)));
    request.on("error", reject);
    request.setTimeout(TIMEOUT_MS, () => request.destroy(new Error(`the proxy didn't open ${target} in time`)));
    request.end();
  });
}

function tunnelOutcome(answer: IncomingMessage, socket: Socket, target: string): Outcome<Socket> {
  if (answer.statusCode === 200) {
    return { ok: true, value: socket };
  }

  socket.destroy();

  return { ok: false, status: answer.statusCode === 403 ? 403 : 502, reason: `The egress proxy refused ${target} (${answer.statusCode}): only the vault's browser origins are reachable (Settings → Data access → Browser).` };
}

function sendBody(request: ClientRequest, body: string | null): Promise<Outcome<IncomingMessage>> {
  return new Promise((resolve, reject) => {
    request.on("response", (answer) => resolve({ ok: true, value: answer }));
    request.on("error", reject);
    request.setTimeout(TIMEOUT_MS, () => request.destroy(new Error(`no answer within ${TIMEOUT_MS / 1000} s`)));
    request.end(body ?? undefined);
  });
}

function headersOf(input: HttpRequestInput, url: URL): OutgoingHttpHeaders {
  const content = input.body === null ? {} : { "Content-Type": input.contentType ?? "application/json" };

  return { ...input.headers, ...content, Host: url.host };
}

async function answerOf(response: IncomingMessage, secrets: string[]): Promise<HttpAnswer> {
  const body = redact(await readCapped(response), secrets);
  const headers = Object.fromEntries(FORWARDED_RESPONSE_HEADERS.filter((name) => response.headers[name] !== undefined).map((name) => [name, String(response.headers[name])]));

  return { status: response.statusCode ?? 0, headers, body: body.slice(0, MAX_BODY_CHARS), bodyCut: body.length > MAX_BODY_CHARS };
}

async function readCapped(response: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  const reader = response[Symbol.asyncIterator]();
  let size = 0;
  let next = await reader.next();

  while (!next.done && size <= MAX_READ_BYTES) {
    chunks.push(next.value as Buffer);
    size += (next.value as Buffer).length;
    next = await reader.next();
  }

  response.destroy();

  return Buffer.concat(chunks).toString("utf8");
}
