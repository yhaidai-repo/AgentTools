// How a run's agent ended: its processes were ended (`isQuiet`), and it finished in success (`hasFinished`).
export interface RunEnding {
  isQuiet: boolean;
  hasFinished: boolean;
}
