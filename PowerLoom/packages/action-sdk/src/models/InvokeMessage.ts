export interface InvokeMessage {
  type: "invoke";
  nonce: string;
  id: number;
  action: string;
  input: unknown;
}
