// What an encoding run came to: the GIF (null when it stopped past the frame limit) and the numbers of the frames it
// saw, repeats merged. Past the limit the counts are those of the frames read before it stopped.
export interface GifEncoding {
  gif: Buffer | null;
  frames: number;
  durationMs: number;
  width: number;
  height: number;
}
