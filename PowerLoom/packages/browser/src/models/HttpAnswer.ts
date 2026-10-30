// What a request through the service answered: status, a few headers and the body (redacted, cut when long).
export interface HttpAnswer {
  status: number;
  headers: Record<string, string>;
  body: string;
  bodyCut: boolean;
}
