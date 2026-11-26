// An unfinished last line is dropped: every message ends with a newline, and a cut-off line could hold half a secret.
export async function* linesOf(chunks: AsyncIterable<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let unfinished = "";

  for await (const chunk of chunks) {
    const lines = (unfinished + decoder.decode(chunk, { stream: true })).split("\n");

    unfinished = lines.pop() ?? "";

    yield* lines;
  }
}
