// What the encoded GIF came to; zero frames and bytes when the render failed before encoding.
export interface EncodedGif {
  frames: number;
  durationMs: number;
  bytes: number;
  width: number;
  height: number;
}
