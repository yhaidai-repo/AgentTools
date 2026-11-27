// An image an agent sees beside an action's answer: base64 bytes and their media type. The agent runtime's ToolImage has the
// same shape; core doesn't depend on the runtime, whose sources the web apps' typecheck would then take in.
export interface ActionImage {
  data: string;
  mimeType: string;
}
