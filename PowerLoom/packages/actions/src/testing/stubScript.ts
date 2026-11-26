// What every stub script starts with: the protocol an SDK-built action speaks, written out so these tests need no bundle.
const PREAMBLE = `
const decoder = new TextDecoder();
const input = Deno.stdin.readable.getReader();
let buffered = "";

async function receive() {
  while (!buffered.includes("\\n")) {
    const { value } = await input.read();
    buffered += decoder.decode(value, { stream: true });
  }

  const end = buffered.indexOf("\\n");
  const line = buffered.slice(0, end);
  buffered = buffered.slice(end + 1);

  return JSON.parse(line);
}

function write(text) {
  let bytes = new TextEncoder().encode(text);

  while (bytes.length > 0) {
    bytes = bytes.subarray(Deno.stdout.writeSync(bytes));
  }
}

const call = await receive();
const send = (message) => write(JSON.stringify({ nonce: call.nonce, ...message }) + "\\n");
const done = (outcome) => send({ type: "result", outcome });
const succeed = (value) => done({ ok: true, value });
let lastId = 0;

async function invoke(action, value) {
  send({ type: "invoke", id: ++lastId, action, input: value });

  return (await receive()).outcome;
}

async function attempt(work) {
  try {
    return await work();
  } catch (error) {
    return error.name + ": " + error.message;
  }
}
`;

export function stubScript(body: string): string {
  return `${PREAMBLE}\n${body}\n`;
}
