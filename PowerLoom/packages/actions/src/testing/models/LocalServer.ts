export interface LocalServer {
  host: string;
  requests: string[];
  close(): void;
}
