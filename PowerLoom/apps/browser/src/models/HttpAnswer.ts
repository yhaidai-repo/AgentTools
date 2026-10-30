// What http_request answers: the status, a few headers and the body, cut and redacted.
export interface HttpAnswer {
  status: number;
  headers: Record<string, string>;
  body: string;
  bodyCut: boolean;
}
